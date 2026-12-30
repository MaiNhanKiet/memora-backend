import type {
  ClaimCoverage,
  ClaimResolution,
  ClaimState,
  ClaimWish,
  OrderPaymentStatus,
  WorkOrderState,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { CLAIM_ENTITY } from '../../../shared/claims/claim-log';
import { readSnapshot } from '../../../shared/orders/design-snapshot';
import { dayOf } from '../../../shared/deliveries/delivery-days';
import type { V3Client } from '../../../shared/v3-client';
import {
  CLAIM_ACTION,
  type ClaimHistoryEntry,
  type ClaimWork,
  type Person,
  type StoredClaim,
  type StoredLine,
  type StoredRing,
} from '../domain/stored-claim';
import type { NewProposal } from '../domain/claim-change';
import { readProposalJson } from '../domain/proposal-json';

const PERSON = {
  select: {
    id: true,
    full_name: true,
    phone: true,
    email: true,
    account_type: true,
  },
} as const;

export const WITH_ORDER = {
  orders: { include: { users: PERSON } },
} satisfies Prisma.ring_itemsInclude;

const WITH_ALL = {
  claim_services: { include: { services: true } },
  users_claims_requester_user_idTousers: PERSON,
  users_claims_received_by_user_idTousers: { select: { full_name: true } },
  ring_items: { include: WITH_ORDER },
  work_orders: {
    include: {
      users_work_orders_jeweler_user_idTousers: { select: { full_name: true } },
    },
  },
  payments: {
    select: { id: true, amount_vnd: true, status: true, paid_at: true },
  },
} satisfies Prisma.claimsInclude;

type ClaimRow = Prisma.claimsGetPayload<{ include: typeof WITH_ALL }>;
type RingRow = Prisma.ring_itemsGetPayload<{ include: typeof WITH_ORDER }>;
type PersonRow = Prisma.usersGetPayload<typeof PERSON>;

export async function readClaim(
  client: V3Client,
  where: Prisma.claimsWhereInput,
): Promise<StoredClaim | undefined> {
  const row = await client.claims.findFirst({ where, include: WITH_ALL });
  return row ? toClaim(row, await readHistory(client, row.id)) : undefined;
}

export async function readHistory(
  client: V3Client,
  claimId: string,
): Promise<ClaimHistoryEntry[]> {
  const rows = await client.audit_events.findMany({
    where: { entity_type: CLAIM_ENTITY, entity_id: claimId },
    include: { users: { select: { id: true, full_name: true } } },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  });
  return rows.map(({ id, action, created_at, users, changes }) => ({
    id,
    action,
    at: created_at,
    actor: users ? { userId: users.id, fullName: users.full_name } : undefined,
    changes: (changes ?? {}) as Record<string, unknown>,
  }));
}

export function toRing(row: RingRow): StoredRing {
  return {
    id: row.id,
    serialNo: row.serial_no ?? undefined,
    design: readSnapshot(row.design_snapshot),
    warrantyExpiresAt: row.warranty_expires_at ?? undefined,
    orderId: row.orders.id,
    orderCode: row.orders.order_code,
    orderStatus: row.orders.status,
    completedAt: row.orders.completed_at ?? undefined,
    owner: toPerson(row.orders.users),
  };
}

function toClaim(
  row: ClaimRow,
  history: readonly ClaimHistoryEntry[],
): StoredClaim {
  const receiver = row.users_claims_received_by_user_idTousers;
  const proposed = readProposed(history);
  return {
    id: row.id,
    code: row.claim_code,
    status: row.status as ClaimState,
    requestedType: row.requested_type as ClaimWish,
    description: row.description,
    serialNo: row.serial_no,
    newSerialNo: row.new_serial_no ?? undefined,
    requester: toPerson(row.users_claims_requester_user_idTousers),
    relation: row.requester_relation ?? undefined,
    pictureIds: row.evidence_asset_ids,
    received:
      row.received_at && receiver
        ? {
            at: row.received_at,
            condition: row.received_condition ?? '',
            by: receiver.full_name,
          }
        : undefined,
    resolution: (row.resolution as ClaimResolution | null) ?? undefined,
    note: row.resolution_note ?? undefined,
    amountVnd: row.amount_vnd,
    lines: toLines(row, proposed?.lines ?? []),
    // The amount of the column counts, the rest is only in the proposal.
    ...(row.resolution && {
      days: proposed?.days,
      isStoreFault: proposed?.isStoreFault,
      refund: proposed?.refund && {
        ...proposed.refund,
        amountVnd: row.amount_vnd,
      },
    }),
    acceptedAt: row.accepted_at ?? undefined,
    dueAt: row.due_at ?? undefined,
    work: row.work_orders ? toWork(row.work_orders) : undefined,
    payment: row.payments
      ? {
          id: row.payments.id,
          amountVnd: row.payments.amount_vnd,
          status: row.payments.status as OrderPaymentStatus,
          paidAt:
            row.payments.status === 'SUCCEEDED'
              ? (row.payments.paid_at ?? undefined)
              : undefined,
        }
      : undefined,
    closedAt: row.closed_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ring: toRing(row.ring_items),
    history,
  };
}

function toWork(row: NonNullable<ClaimRow['work_orders']>): ClaimWork {
  return {
    id: row.id,
    code: row.work_order_code,
    status: row.status as WorkOrderState,
    jewelerName: row.users_work_orders_jeweler_user_idTousers.full_name,
    dueDate: row.due_date ? dayOf(row.due_date) : undefined,
  };
}

function toPerson(row: PersonRow): Person {
  return {
    userId: row.id,
    fullName: row.full_name,
    phone: row.phone ?? undefined,
    email: row.email ?? undefined,
    hasAccount: row.account_type === 'REGISTERED',
  };
}

/** The last one, also when nobody agreed to it. */
function readProposed(
  history: readonly ClaimHistoryEntry[],
): NewProposal | undefined {
  const proposed = history.findLast(
    ({ action }) => action === CLAIM_ACTION.PROPOSED,
  );
  return proposed && readProposalJson(proposed.changes);
}

/** In the order they were proposed. A service is in a proposal once. */
function toLines(row: ClaimRow, lines: NewProposal['lines']): StoredLine[] {
  const placeOf = (serviceId: string) =>
    lines.findIndex((line) => line.serviceId === serviceId);
  return row.claim_services
    .toSorted((a, b) => placeOf(a.service_id) - placeOf(b.service_id))
    .map((line) => {
      const used = lines[placeOf(line.service_id)];
      return {
        id: line.id,
        serviceId: line.service_id,
        serviceName: line.services.name,
        coverage: line.coverage_type as ClaimCoverage,
        quantity: line.quantity,
        unitPriceVnd: line.unit_price_vnd,
        materialFeeVnd: line.material_fee_vnd,
        note: line.note ?? undefined,
        durationDays: line.services.duration_days,
        currentPriceVnd: line.services.price_vnd ?? undefined,
        metalGrams: used?.metalGrams,
        stones: used?.stones ?? [],
      };
    });
}

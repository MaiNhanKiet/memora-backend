import type { ClaimState, ClaimWish } from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { CLAIM_ENTITY } from '../../../shared/claims/claim-log';
import type { V3Client } from '../../../shared/v3-client';
import type {
  ClaimCounts,
  ClaimFilter,
  ListedClaim,
} from '../application/claim-store.port';
import { CLAIM_ACTION } from '../domain/stored-claim';

/** Conditions on a claim `c`. The numbers and the lists use the same ones. */
const IS_OPEN = Prisma.sql`c.status NOT IN ('CLOSED', 'REJECTED', 'CANCELLED')`;
const IS_ESCALATED = Prisma.sql`EXISTS (
  SELECT 1 FROM platform.audit_events e
  WHERE e.entity_type = ${CLAIM_ENTITY} AND e.entity_id = c.id
    AND e.action = ${CLAIM_ACTION.ESCALATED})`;
/** `isShownToOwner` in SQL. */
const IS_SHOWN_TO_OWNER = Prisma.sql`EXISTS (
  SELECT 1 FROM platform.audit_events e
  WHERE e.entity_type = ${CLAIM_ENTITY} AND e.entity_id = c.id
    AND e.action = ${CLAIM_ACTION.PROPOSED} AND e.changes->>'resolution' = 'REFUND')`;
const isOverdue = (now: Date) => Prisma.sql`(${IS_OPEN} AND c.due_at < ${now})`;

const FROM = Prisma.sql`
  FROM after_sales.claims c
  JOIN iam.users u ON u.id = c.requester_user_id
  JOIN ordering.ring_items r ON r.id = c.ring_item_id
  JOIN ordering.orders o ON o.id = r.order_id`;

interface ListedRow {
  id: string;
  ring_item_id: string;
  claim_code: string;
  status: string;
  requested_type: string;
  resolution: string | null;
  amount_vnd: bigint;
  fee_paid_at: Date | null;
  has_work_order: boolean;
  serial_no: string;
  new_serial_no: string | null;
  ring_name: string;
  is_ring_in_store: boolean;
  requester_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  owner_id: string;
  is_shown_to_owner: boolean;
  is_escalated: boolean;
  due_at: Date | null;
  created_at: Date;
  updated_at: Date;
  closed_at: Date | null;
}

/** Newest first. */
export async function listClaims(
  client: V3Client,
  where: Prisma.Sql,
  page?: { readonly skip: number; readonly take: number },
): Promise<ListedClaim[]> {
  const rows = await client.$queryRaw<ListedRow[]>`
    SELECT c.id, c.ring_item_id, c.claim_code, c.status, c.requested_type, c.resolution,
      c.amount_vnd, c.work_order_id IS NOT NULL AS has_work_order,
      (SELECT p.paid_at FROM ordering.payments p
        WHERE p.id = c.payment_id AND p.status = 'SUCCEEDED') AS fee_paid_at,
      c.serial_no, c.new_serial_no,
      coalesce(r.design_snapshot->>'template', '') AS ring_name,
      c.received_at IS NOT NULL AS is_ring_in_store,
      u.id AS requester_id, u.full_name, u.phone, u.email,
      o.customer_id AS owner_id, ${IS_SHOWN_TO_OWNER} AS is_shown_to_owner,
      ${IS_ESCALATED} AS is_escalated,
      c.due_at, c.created_at, c.updated_at, c.closed_at
    ${FROM}
    WHERE ${where}
    ORDER BY c.created_at DESC, c.id DESC
    ${page ? Prisma.sql`LIMIT ${page.take} OFFSET ${page.skip}` : Prisma.empty}`;
  return rows.map((row) => ({
    id: row.id,
    ringItemId: row.ring_item_id,
    code: row.claim_code,
    status: row.status as ClaimState,
    requestedType: row.requested_type as ClaimWish,
    resolution: row.resolution ?? undefined,
    amountVnd: row.amount_vnd,
    isFeePaid: row.fee_paid_at !== null,
    feePaidAt: row.fee_paid_at ?? undefined,
    hasWorkOrder: row.has_work_order,
    serialNo: row.serial_no,
    newSerialNo: row.new_serial_no ?? undefined,
    ringName: row.ring_name,
    isRingInStore: row.is_ring_in_store,
    requester: {
      userId: row.requester_id,
      fullName: row.full_name,
      phone: row.phone ?? undefined,
      email: row.email ?? undefined,
    },
    ownerId: row.owner_id,
    isShownToOwner: row.is_shown_to_owner,
    isEscalated: row.is_escalated,
    dueAt: row.due_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    closedAt: row.closed_at ?? undefined,
  }));
}

export function claimsOfRings(ringItemIds: readonly string[]): Prisma.Sql {
  return Prisma.sql`c.ring_item_id = ANY(${[...ringItemIds]}::uuid[])`;
}

export async function countClaims(
  client: V3Client,
  where: Prisma.Sql,
): Promise<number> {
  const [{ total }] = await client.$queryRaw<[{ total: number }]>`
    SELECT count(*)::int AS total ${FROM} WHERE ${where}`;
  return total;
}

export async function countStages(
  client: V3Client,
  now: Date,
): Promise<ClaimCounts> {
  const rows = await client.$queryRaw<
    {
      status: string;
      total: number;
      overdue: number;
      needs_manager: number;
    }[]
  >`
    SELECT c.status, count(*)::int AS total,
      count(*) FILTER (WHERE ${isOverdue(now)})::int AS overdue,
      count(*) FILTER (WHERE ${IS_OPEN} AND ${IS_ESCALATED})::int AS needs_manager
    FROM after_sales.claims c
    GROUP BY c.status`;
  const sum = (key: 'overdue' | 'needs_manager') =>
    rows.reduce((total, row) => total + row[key], 0);
  return {
    byStatus: new Map(
      rows.map(({ status, total }) => [status as ClaimState, total]),
    ),
    overdue: sum('overdue'),
    needsManager: sum('needs_manager'),
  };
}

export function toWhere({
  claimantId,
  isOpen,
  status,
  search,
  waiting,
  now,
}: ClaimFilter): Prisma.Sql {
  const conditions = [Prisma.sql`TRUE`];
  if (claimantId) {
    conditions.push(Prisma.sql`(
      c.requester_user_id = ${claimantId}::uuid
      OR (o.customer_id = ${claimantId}::uuid AND ${IS_SHOWN_TO_OWNER}))`);
  }
  if (isOpen !== undefined) {
    conditions.push(isOpen ? IS_OPEN : Prisma.sql`NOT (${IS_OPEN})`);
  }
  if (status) conditions.push(Prisma.sql`c.status = ${status}`);
  if (search) {
    // `%` and `_` are letters like any other here.
    const text = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    conditions.push(Prisma.sql`(
      c.claim_code ILIKE ${text} OR c.serial_no ILIKE ${text}
      OR c.new_serial_no ILIKE ${text} OR u.full_name ILIKE ${text}
      OR u.phone ILIKE ${phoneText(search) ?? text} OR u.email ILIKE ${text})`);
  }
  switch (waiting) {
    case 'OVERDUE':
      conditions.push(isOverdue(now));
      break;
    case 'MANAGER':
      conditions.push(Prisma.sql`(${IS_OPEN} AND ${IS_ESCALATED})`);
      break;
    case 'STORE':
      conditions.push(Prisma.sql`c.status IN ('SUBMITTED', 'UNDER_REVIEW')`);
      break;
  }
  return Prisma.join(conditions, ' AND ');
}

/** Phones are stored as +84…, people type 09… */
function phoneText(search: string): string | undefined {
  const digits = search.replace(/[\s.-]/g, '');
  return /^0\d{2,}$/.test(digits) ? `%+84${digits.slice(1)}%` : undefined;
}

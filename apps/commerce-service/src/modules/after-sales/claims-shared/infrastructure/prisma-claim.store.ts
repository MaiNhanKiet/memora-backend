import { Injectable } from '@nestjs/common';
import { CLAIM_LIMITS, CLAIM_REASONS } from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { lockClaim, recordClaim } from '../../../shared/claims/claim-log';
import { lockOrder } from '../../../shared/orders/lock-order';
import { readableCode } from '../../../shared/readable-code';
import { Refusal } from '../../../shared/refusal';
import {
  issuedForWork,
  issuedOfRings,
  type IssuedPart,
} from '../../../shared/stock-levels/issued-parts';
import type { V3Client } from '../../../shared/v3-client';
import { withNewCode } from '../../../shared/with-new-code';
import type {
  ClaimCounts,
  ClaimFilter,
  ClaimStepInput,
  ClaimStore,
  ClaimTarget,
  ListedClaim,
  NewClaim,
} from '../application/claim-store.port';
import {
  amountOf,
  amountOfProposal,
  type ClaimChange,
  type ClaimEventEntry,
} from '../domain/claim-change';
import type { RefundMoney } from '../domain/money-back';
import type { RepairOffers } from '../domain/repair-offers';
import { requireClaimable, requireSerial } from '../domain/ring-refusal';
import {
  CLAIM_ACTION,
  isOver,
  isShownToOwner,
  type ClaimHistoryEntry,
  type StoredClaim,
  type StoredRing,
} from '../domain/stored-claim';
import { readOffers } from './claim-offers';
import { readClaim, readHistory } from './claim-rows';
import { countClaims, countStages, listClaims, toWhere } from './listed-claims';
import { moveParts, openMoneyBack, readRefundMoney } from './plan-effects';
import { readRings } from './prisma-claim-rings';
import { hashOf, isSentAgain } from './sent-again';

type Change = ClaimStore['change'];

@Injectable()
export class PrismaClaimStore implements ClaimStore {
  constructor(private readonly prisma: PrismaService) {}

  find(target: ClaimTarget): Promise<StoredClaim | undefined> {
    return findClaim(this.prisma, target);
  }

  async change(
    input: ClaimStepInput,
    decide: Parameters<Change>[1],
  ): ReturnType<Change> {
    // The ring of a claim and its order never change, so they are read before the locks.
    const { ring } = await requireClaim(this.prisma, input);
    const { refusal, ...answer } = await this.prisma.$transaction(
      async (tx) => {
        const { payments } = await lockOrder(tx, ring.orderId);
        await lockClaim(tx, { id: input.claimId });
        const claim = await requireClaim(tx, input);
        if (isSentAgain(claim, input.request)) {
          return { claim, isNew: false, shortOrders: [] };
        }
        const { actorUserId } = input;
        const now = input.clock();
        const change = await decide(claim, {
          now,
          offers: (serviceWarrantyDays) =>
            readOffers(tx, claim.ring, { now, serviceWarrantyDays }),
          refundMoney: () => readRefundMoney(tx, claim.ring),
        });
        const refundId =
          change.starts === 'REFUND'
            ? await openMoneyBack(tx, claim, change, payments, {
                actorUserId,
                now,
              })
            : undefined;
        await save(tx, claim, change, now, refundId);
        await writeEvents(tx, claim, change, {
          actorUserId,
          // A refused step can be sent again: it was not done.
          request: change.refusal ? undefined : hashOf(input.request),
          now,
        });
        const shortOrders = await moveParts(tx, claim, change, {
          actorUserId,
          now,
        });
        return {
          claim: await requireClaim(tx, { claimId: claim.id }),
          isNew: true,
          shortOrders,
          refusal: change.refusal,
        };
      },
    );
    if (refusal) throw refusal;
    return answer;
  }

  create({
    ring: { ring },
    requesterId,
    received,
    actorUserId,
    now,
    ...asked
  }: NewClaim): Promise<StoredClaim> {
    // Another claim of the ring in the same moment (`claims_one_open_uq`) comes back here and is refused.
    return withNewCode(() =>
      this.prisma.$transaction(async (tx) => {
        const [found] = await readRings(tx, { id: ring.id });
        if (!found) throw new Refusal(CLAIM_REASONS.RING_NOT_FOUND);
        requireClaimable(found);
        const serialNo = requireSerial(found.ring, ring.serialNo);
        const { id } = await tx.claims.create({
          data: {
            claim_code: readableCode('BH'),
            ring_item_id: ring.id,
            serial_no: serialNo,
            requester_user_id: requesterId,
            requester_relation: asked.relation,
            requested_type: asked.requestedType,
            description: asked.description,
            evidence_asset_ids: [...asked.pictureIds],
            status: received ? 'UNDER_REVIEW' : 'SUBMITTED',
            ...(received && {
              received_at: now,
              received_by_user_id: actorUserId,
              received_condition: received.condition,
            }),
            due_at: asked.dueAt,
            created_at: now,
            updated_at: now,
          },
          select: { id: true },
        });
        const events: ClaimEventEntry[] = [
          {
            action: CLAIM_ACTION.SUBMITTED,
            facts: { requested_type: asked.requestedType },
          },
          ...(received
            ? [
                {
                  action: CLAIM_ACTION.RING_RECEIVED,
                  facts: { condition: received.condition },
                },
              ]
            : []),
        ];
        await recordClaim(tx, id, events, { actorUserId, now });
        return requireClaim(tx, { claimId: id });
      }),
    );
  }

  offers(
    ring: StoredRing,
    at: Parameters<ClaimStore['offers']>[1],
  ): Promise<RepairOffers> {
    return readOffers(this.prisma, ring, at);
  }

  refundMoney(ring: StoredRing): Promise<RefundMoney> {
    return readRefundMoney(this.prisma, ring);
  }

  async issuedParts({
    resolution,
    ring,
    work,
  }: StoredClaim): Promise<IssuedPart[]> {
    if (!work) return [];
    // Of the old ring nothing is left: what is issued is for the new one.
    if (resolution === 'EXCHANGE') {
      return issuedOfRings(this.prisma, { id: ring.id });
    }
    return issuedForWork(
      this.prisma,
      await this.prisma.work_orders.findUniqueOrThrow({
        where: { id: work.id },
      }),
    );
  }

  async uploaders(assetIds: readonly string[]): Promise<Map<string, string>> {
    if (assetIds.length === 0) return new Map();
    const rows = await this.prisma.assets.findMany({
      where: { id: { in: [...assetIds] } },
      select: { id: true, uploaded_by_user_id: true },
    });
    return new Map(
      rows.flatMap(({ id, uploaded_by_user_id }) =>
        uploaded_by_user_id ? [[id, uploaded_by_user_id] as const] : [],
      ),
    );
  }

  async list(
    filter: ClaimFilter,
    page: { readonly skip: number; readonly take: number },
  ): Promise<{ items: ListedClaim[]; total: number }> {
    const where = toWhere(filter);
    const [items, total] = await Promise.all([
      listClaims(this.prisma, where, page),
      countClaims(this.prisma, where),
    ]);
    return { items, total };
  }

  counts(now: Date): Promise<ClaimCounts> {
    return countStages(this.prisma, now);
  }

  async history(claimId: string): Promise<ClaimHistoryEntry[] | undefined> {
    const known = await this.prisma.claims.count({ where: { id: claimId } });
    return known ? readHistory(this.prisma, claimId) : undefined;
  }
}

async function findClaim(
  client: V3Client,
  { claimId, claimantId }: ClaimTarget,
): Promise<StoredClaim | undefined> {
  const claim = await readClaim(client, { id: claimId });
  const isTheirs =
    !claimantId ||
    claim?.requester.userId === claimantId ||
    (claim?.ring.owner.userId === claimantId && isShownToOwner(claim));
  return isTheirs ? claim : undefined;
}

async function requireClaim(
  client: V3Client,
  target: ClaimTarget,
): Promise<StoredClaim> {
  const claim = await findClaim(client, target);
  if (!claim) throw new Refusal(CLAIM_REASONS.NOT_FOUND);
  return claim;
}

async function save(
  tx: Prisma.TransactionClient,
  claim: StoredClaim,
  change: ClaimChange,
  now: Date,
  refundId: string | undefined,
): Promise<void> {
  const { status, dueAt, received, proposal, unitPrices } = change;
  const acceptedAt =
    change.acceptedAt === undefined ? claim.acceptedAt : change.acceptedAt;
  const isKept = acceptedAt || status === 'WAITING_CONFIRMATION';
  const pictureIds = [
    ...new Set([...claim.pictureIds, ...(change.newPictureIds ?? [])]),
  ];
  if (pictureIds.length > CLAIM_LIMITS.PICTURES) {
    throw new Refusal(CLAIM_REASONS.TOO_MANY_PICTURES);
  }
  if (proposal || !isKept) {
    await tx.claim_services.deleteMany({ where: { claim_id: claim.id } });
  }
  if (proposal) {
    await tx.claim_services.createMany({
      data: proposal.lines.map((line) => ({
        claim_id: claim.id,
        service_id: line.serviceId,
        coverage_type: line.coverage,
        quantity: line.quantity,
        unit_price_vnd: line.unitPriceVnd,
        material_fee_vnd: line.materialFeeVnd,
        note: line.note,
      })),
    });
  }
  for (const [id, unit_price_vnd] of unitPrices ?? []) {
    await tx.claim_services.update({ where: { id }, data: { unit_price_vnd } });
  }
  await tx.claims.update({
    where: { id: claim.id },
    data: {
      status,
      due_at: dueAt,
      evidence_asset_ids: pictureIds,
      ...(received && {
        received_at: now,
        received_by_user_id: received.byUserId,
        received_condition: received.condition,
      }),
      accepted_at: acceptedAt ?? null,
      ...toPlan(claim, change, Boolean(isKept)),
      ...(change.undoesPlan && { new_serial_no: null, payment_id: null }),
      ...(refundId && { payment_id: refundId }),
      ...(isOver({ status }) && { closed_at: now }),
      updated_at: now,
    },
  });
}

/** Resolution, note and amount: a new proposal, the one of before, or none any more. */
function toPlan(
  { lines }: StoredClaim,
  { proposal, unitPrices, rejectNote }: ClaimChange,
  isKept: boolean,
): Prisma.claimsUncheckedUpdateInput {
  if (proposal) {
    return {
      resolution: proposal.resolution,
      resolution_note: proposal.note,
      amount_vnd: amountOfProposal(proposal),
    };
  }
  if (!isKept) {
    return {
      resolution: null,
      resolution_note: rejectNote ?? null,
      amount_vnd: 0n,
    };
  }
  if (!unitPrices?.size) return {};
  return {
    amount_vnd: amountOf(
      lines.map((line) => ({
        ...line,
        unitPriceVnd: unitPrices.get(line.id) ?? line.unitPriceVnd,
      })),
    ),
  };
}

async function writeEvents(
  tx: Prisma.TransactionClient,
  claim: StoredClaim,
  { status, events }: ClaimChange,
  {
    actorUserId,
    request,
    now,
  }: {
    readonly actorUserId: string;
    readonly request?: string;
    readonly now: Date;
  },
): Promise<void> {
  const entries = events.map(({ action, facts }, index) => {
    const isLast = index === events.length - 1;
    return {
      action,
      facts: {
        ...facts,
        ...(isLast &&
          status !== claim.status && { status: [claim.status, status] }),
        ...(isLast && request && { request }),
      },
    };
  });
  await recordClaim(tx, claim.id, entries, { actorUserId, now });
}

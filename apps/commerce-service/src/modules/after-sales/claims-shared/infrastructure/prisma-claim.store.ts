import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { CLAIM_LIMITS, CLAIM_REASONS } from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { readableCode } from '../../../shared/readable-code';
import { Refusal } from '../../../shared/refusal';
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
  type ClaimChange,
  type ClaimEventEntry,
} from '../domain/claim-change';
import type { RepairOffers } from '../domain/repair-offers';
import { requireClaimable, requireSerial } from '../domain/ring-refusal';
import {
  CLAIM_ACTION,
  isOver,
  type ClaimHistoryEntry,
  type StoredClaim,
  type StoredRing,
} from '../domain/stored-claim';
import { readOffers } from './claim-offers';
import { CLAIM_ENTITY, readClaim, readHistory } from './claim-rows';
import { countClaims, countStages, listClaims, toWhere } from './listed-claims';
import { readRings } from './prisma-claim-rings';

type Change = ClaimStore['change'];

@Injectable()
export class PrismaClaimStore implements ClaimStore {
  constructor(private readonly prisma: PrismaService) {}

  find({
    claimId,
    requesterId,
  }: ClaimTarget): Promise<StoredClaim | undefined> {
    return readClaim(this.prisma, {
      id: claimId,
      requester_user_id: requesterId,
    });
  }

  async change(
    input: ClaimStepInput,
    decide: Parameters<Change>[1],
  ): ReturnType<Change> {
    const { refusal, ...answer } = await this.prisma.$transaction(
      async (tx) => {
        const claim = await lockClaim(tx, input);
        const request = hashOf(input.request);
        const last = claim.history.findLast(
          ({ action }) => action !== CLAIM_ACTION.OVERDUE,
        );
        if (last?.changes.request === request) return { claim, isNew: false };
        const now = input.clock();
        const change = await decide(claim, {
          now,
          offers: (serviceWarrantyDays) =>
            readOffers(tx, claim.ring, { now, serviceWarrantyDays }),
        });
        await save(tx, claim, change, now);
        await writeEvents(tx, claim, change, {
          actorUserId: input.actorUserId,
          // A refused step can be sent again: it was not done.
          request: change.refusal ? undefined : request,
          now,
        });
        return {
          claim: await requireClaim(tx, { claimId: claim.id }),
          isNew: true,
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
        for (const [index, { action, facts }] of events.entries()) {
          await recordAudit(tx, {
            actorUserId,
            action,
            entityType: CLAIM_ENTITY,
            entityId: id,
            changes: facts,
            at: new Date(now.getTime() + index),
          });
        }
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

async function lockClaim(
  tx: Prisma.TransactionClient,
  target: ClaimTarget,
): Promise<StoredClaim> {
  await tx.$queryRaw`
    SELECT id FROM after_sales.claims
    WHERE id = ${target.claimId}::uuid FOR UPDATE`;
  return requireClaim(tx, target);
}

async function requireClaim(
  tx: Prisma.TransactionClient,
  { claimId, requesterId }: ClaimTarget,
): Promise<StoredClaim> {
  const claim = await readClaim(tx, {
    id: claimId,
    requester_user_id: requesterId,
  });
  if (!claim) throw new Refusal(CLAIM_REASONS.NOT_FOUND);
  return claim;
}

function hashOf(request: readonly unknown[]): string {
  return createHash('sha256').update(JSON.stringify(request)).digest('hex');
}

async function save(
  tx: Prisma.TransactionClient,
  claim: StoredClaim,
  change: ClaimChange,
  now: Date,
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
      amount_vnd: amountOf(proposal.lines),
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

/** Each one later than the one before it: the order is what the claim is read by. */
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
  const last = claim.history.at(-1)?.at.getTime() ?? 0;
  const first = Math.max(now.getTime(), last + 1);
  for (const [index, { action, facts }] of events.entries()) {
    const isLast = index === events.length - 1;
    await recordAudit(tx, {
      actorUserId,
      action,
      entityType: CLAIM_ENTITY,
      entityId: claim.id,
      changes: {
        ...facts,
        ...(isLast &&
          status !== claim.status && { status: [claim.status, status] }),
        ...(isLast && request && { request }),
      },
      at: new Date(first + index),
    });
  }
}

import type { claims, Prisma } from '../../../../generated/prisma/client';
import { recordAudit } from '../audit-trail/record-audit';

type Transaction = Prisma.TransactionClient;

/** `audit_events.entity_type` of a claim. */
export const CLAIM_ENTITY = 'claims';

/** `audit_events.action` of a claim. Production and Ordering write those of the repair and of its fee. */
export const CLAIM_ACTION = {
  SUBMITTED: 'CLAIM_SUBMITTED',
  INFO_ASKED: 'CLAIM_INFO_ASKED',
  INFO_SENT: 'CLAIM_INFO_SENT',
  RING_ASKED: 'CLAIM_RING_ASKED',
  RING_RECEIVED: 'CLAIM_RING_RECEIVED',
  PROPOSED: 'CLAIM_PROPOSED',
  REPRICED: 'CLAIM_REPRICED',
  AGREED: 'CLAIM_AGREED',
  DECLINED: 'CLAIM_DECLINED',
  PLAN_CONFIRMED: 'CLAIM_PLAN_CONFIRMED',
  WORK_WAITS: 'CLAIM_WORK_WAITS',
  WORK_STARTED: 'CLAIM_WORK_STARTED',
  WORK_MOVED: 'CLAIM_WORK_MOVED',
  WORK_STOPPED: 'CLAIM_WORK_STOPPED',
  WORK_PASSED: 'CLAIM_WORK_PASSED',
  FEE_PAID: 'CLAIM_FEE_PAID',
  PICKUP_REMINDED: 'CLAIM_PICKUP_REMINDED',
  REJECTED: 'CLAIM_REJECTED',
  CANCELLED: 'CLAIM_CANCELLED',
  ESCALATED: 'CLAIM_ESCALATED',
  OVERDUE: 'CLAIM_OVERDUE',
  CLOSED: 'CLAIM_CLOSED',
} as const;
export type ClaimAction = (typeof CLAIM_ACTION)[keyof typeof CLAIM_ACTION];

export interface ClaimLogEntry {
  readonly action: ClaimAction;
  readonly facts?: Prisma.InputJsonObject;
}

/** Of a claim whose order is locked already, when it is needed: the order always comes first. */
export async function lockClaim(
  tx: Transaction,
  where: { readonly id: string } | { readonly work_order_id: string },
): Promise<claims | null> {
  if ('id' in where) {
    await tx.$queryRaw`
      SELECT id FROM after_sales.claims
      WHERE id = ${where.id}::uuid FOR UPDATE`;
  } else {
    await tx.$queryRaw`
      SELECT id FROM after_sales.claims
      WHERE work_order_id = ${where.work_order_id}::uuid FOR UPDATE`;
  }
  return tx.claims.findFirst({ where });
}

/** Each entry is later than the one before it: the order is what a claim is read by. The claim is locked. */
export async function recordClaim(
  tx: Transaction,
  claimId: string,
  entries: readonly ClaimLogEntry[],
  { actorUserId, now }: { readonly actorUserId?: string; readonly now: Date },
): Promise<void> {
  const { _max } = await tx.audit_events.aggregate({
    where: { entity_type: CLAIM_ENTITY, entity_id: claimId },
    _max: { created_at: true },
  });
  const last = _max.created_at?.getTime() ?? 0;
  const first = Math.max(now.getTime(), last + 1);
  for (const [index, { action, facts }] of entries.entries()) {
    await recordAudit(tx, {
      actorUserId,
      action,
      entityType: CLAIM_ENTITY,
      entityId: claimId,
      changes: facts,
      at: new Date(first + index),
    });
  }
}

import type {
  claims,
  payments,
  Prisma,
} from '../../../../../generated/prisma/client';
import {
  CLAIM_ACTION,
  lockClaim,
  recordClaim,
} from '../../../shared/claims/claim-log';

type Transaction = Prisma.TransactionClient;

interface By {
  readonly actorUserId?: string;
  readonly now: Date;
}

/** Refunds of an order that a claim opened for a ring that was given back. */
export interface Returns {
  /** Sent or still open, without the fee of a repair. */
  readonly returnedVnd: bigint;
  /** Their refund failed, the one that waits longest first. The money is still owed. */
  readonly failed: readonly claims[];
}

/** The order is locked, and `known` are its payments. */
export async function readReturns(
  tx: Transaction,
  orderId: string,
  known: readonly payments[],
  feesBack: ReadonlyMap<string, bigint>,
): Promise<Returns> {
  const returned = await tx.claims.findMany({
    where: {
      resolution: 'REFUND',
      payment_id: { not: null },
      ring_items: { order_id: orderId },
    },
    orderBy: [{ accepted_at: 'asc' }, { id: 'asc' }],
  });
  const refundOf = ({ payment_id }: claims) =>
    known.find(({ id }) => id === payment_id);
  return {
    returnedVnd: returned.reduce((sum, claim) => {
      const refund = refundOf(claim);
      return refund && refund.status !== 'FAILED'
        ? sum + refund.amount_vnd - (feesBack.get(refund.id) ?? 0n)
        : sum;
    }, 0n),
    failed: returned.filter(
      (claim) =>
        claim.status === 'REFUND_PENDING' &&
        refundOf(claim)?.status === 'FAILED',
    ),
  };
}

/** The claim waits for the new refund from now on. */
export async function renewReturn(
  tx: Transaction,
  { id }: claims,
  refundId: string,
  by: By,
): Promise<void> {
  const claim = await lockClaim(tx, { id });
  await tx.claims.update({
    where: { id },
    data: { payment_id: refundId, updated_at: by.now },
  });
  await recordClaim(
    tx,
    id,
    [
      {
        action: CLAIM_ACTION.REFUND_RENEWED,
        facts: { payment_id: [claim?.payment_id ?? null, refundId] },
      },
    ],
    by,
  );
}

/**
 * The money for a ring is back, so its claim is over and the ring has no warranty any more. The order and
 * its other rings stay as they are. Undefined: the refund was for something else.
 */
export async function closeReturn(
  tx: Transaction,
  refundId: string,
  by: By,
): Promise<claims | undefined> {
  const claim = await lockClaim(tx, { payment_id: refundId });
  if (claim?.status !== 'REFUND_PENDING') return undefined;
  const closed = await tx.claims.update({
    where: { id: claim.id },
    data: { status: 'CLOSED', closed_at: by.now, updated_at: by.now },
  });
  await tx.ring_items.updateMany({
    where: { id: claim.ring_item_id, warranty_expires_at: { gt: by.now } },
    data: { warranty_expires_at: by.now, updated_at: by.now },
  });
  await recordClaim(
    tx,
    claim.id,
    [
      {
        action: CLAIM_ACTION.CLOSED,
        facts: { refund_id: refundId, status: [claim.status, 'CLOSED'] },
      },
    ],
    by,
  );
  return closed;
}

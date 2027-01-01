import type { payments, Prisma } from '../../../../../generated/prisma/client';
import { recordClaim } from '../../../shared/claims/claim-log';
import { openRefund, toStored } from '../../../shared/refunds/open-refund';
import { refundableOf } from '../../../shared/refunds/refundable';
import { readFeesBack } from '../../../shared/refunds/repair-fees';
import { Refusal } from '../../../shared/refusal';
import {
  lockStock,
  releaseRings,
  serveWaitingRings,
} from '../../../shared/stock-levels/hold-stock';
import { writeOffRings } from '../../../shared/stock-levels/write-off-rings';
import type { ShortOrder } from '../../../shared/stock-levels/write-shortages';
import type { V3Client } from '../../../shared/v3-client';
import type { ClaimChange } from '../domain/claim-change';
import type { RefundMoney } from '../domain/money-back';
import {
  CLAIM_ACTION,
  hasRingToWriteOff,
  type StoredClaim,
  type StoredRing,
} from '../domain/stored-claim';

type Transaction = Prisma.TransactionClient;

interface By {
  readonly actorUserId: string;
  readonly now: Date;
}

/** The order of the ring must be locked when `client` is a transaction that opens a refund afterwards. */
export async function readRefundMoney(
  client: V3Client,
  { id, orderId }: Pick<StoredRing, 'id' | 'orderId'>,
): Promise<RefundMoney> {
  const { price_vnd } = await client.ring_items.findUniqueOrThrow({
    where: { id },
    select: { price_vnd: true },
  });
  const known = await client.payments.findMany({
    where: { order_id: orderId },
  });
  const feesBack = await readFeesBack(client, orderId);
  const earlier = await client.claims.findMany({
    where: { ring_item_id: id, resolution: 'REFUND' },
    select: { payment_id: true },
  });
  const backVnd = known
    .filter(
      (row) =>
        earlier.some(({ payment_id }) => payment_id === row.id) &&
        (row.status === 'SUCCEEDED' || row.status === 'PENDING'),
    )
    .reduce(
      (sum, { id: refundId, amount_vnd }) =>
        sum + amount_vnd - (feesBack.get(refundId) ?? 0n),
      0n,
    );
  const ofRingVnd = price_vnd - backVnd;
  const ofOrderVnd = refundableOf(toStored(known, feesBack));
  const mostVnd = ofRingVnd < ofOrderVnd ? ofRingVnd : ofOrderVnd;
  return {
    mostVnd: mostVnd > 0n ? mostVnd : 0n,
    sourcePaymentIds: known
      .filter(
        ({ payment_type, status }) =>
          (payment_type === 'DEPOSIT' || payment_type === 'BALANCE') &&
          status === 'SUCCEEDED',
      )
      .map((row) => row.id),
  };
}

/**
 * The money of an agreed REFUND waits for a Manager from now on. Gives the id of the refund. The order is
 * locked, `known` are its payments. Another open refund of the order refuses the whole step.
 */
export async function openMoneyBack(
  tx: Transaction,
  claim: StoredClaim,
  change: Pick<ClaimChange, 'proposal'>,
  known: readonly payments[],
  { actorUserId, now }: By,
): Promise<string> {
  const { refund, isStoreFault } = change.proposal ?? claim;
  if (!refund) throw new Error('A refund was agreed without an amount');
  const { mostVnd } = await readRefundMoney(tx, claim.ring);
  const { feeBackVnd = 0n } = refund;
  const opened = await openRefund(tx, {
    orderId: claim.ring.orderId,
    payments: known,
    amountVnd: refund.amountVnd,
    reason: isStoreFault
      ? `Hoàn tiền nhẫn cửa hàng làm mất hoặc làm hỏng theo yêu cầu ${claim.code}`
      : `Hoàn tiền trả nhẫn theo yêu cầu ${claim.code}`,
    actorUserId,
    sourcePaymentId: refund.sourcePaymentId,
    limitVnd: mostVnd + feeBackVnd,
    feeBackVnd,
    now,
  });
  if ('refused' in opened) throw new Refusal(opened.refused);
  return opened.refundId;
}

/**
 * What an agreed plan does to the ring and its parts; the claim itself is saved already, because the waiting
 * lists look at it. Of the order nothing changes. Gives the orders that miss something now.
 */
export async function moveParts(
  tx: Transaction,
  claim: StoredClaim,
  { starts, freesParts, isRenumbered }: ClaimChange,
  { actorUserId, now }: By,
): Promise<ShortOrder[]> {
  const ring = { id: claim.ring.id };
  if (isRenumbered) {
    await tx.ring_items.update({
      where: ring,
      data: { serial_no: claim.newSerialNo, updated_at: now },
    });
  }
  if (starts === 'REFUND') {
    // Ordered for an exchange that is off now: nobody else can use it.
    await tx.custom_blank_orders.updateMany({
      where: {
        status: { in: ['ORDERED', 'QC_PASSED'] },
        ring_item_components: { ring_item_id: ring.id },
      },
      data: { status: 'CANCELLED', reason: claim.code, updated_at: now },
    });
  }
  if (starts !== 'EXCHANGE' && !freesParts) return [];
  await lockStock(tx);
  if (freesParts) await releaseRings(tx, ring, now);
  if (starts === 'EXCHANGE' && hasRingToWriteOff(claim)) {
    const facts = await writeOffRings(tx, ring, { reason: claim.code, now });
    await recordClaim(
      tx,
      claim.id,
      [{ action: CLAIM_ACTION.RING_WRITTEN_OFF, facts }],
      { actorUserId, now },
    );
  }
  return serveWaitingRings(tx, now);
}

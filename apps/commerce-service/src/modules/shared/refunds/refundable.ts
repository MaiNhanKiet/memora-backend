import type { OrderPaymentStatus, OrderPaymentType } from '@app/contracts';

interface Paid {
  readonly type: OrderPaymentType;
  readonly status: OrderPaymentStatus;
  readonly amountVnd: bigint;
  /** Of a REFUND: what kind of payment it gives back. */
  readonly refundOf?: OrderPaymentType;
  /** Of a REFUND: the fee of a repair in it. */
  readonly feeBackVnd?: bigint;
}

/**
 * What can still go back: DEPOSIT and BALANCE that came in, minus refunds that are done or open
 * (section 4 of the Ordering document). A fee of a claim is no money of the order, also when it goes back
 * together with the price of the ring.
 */
export function refundableOf(payments: readonly Paid[]): bigint {
  return payments.reduce((sum, payment) => {
    const { type, status, amountVnd, refundOf } = payment;
    if (type === 'DEPOSIT' || type === 'BALANCE') {
      return status === 'SUCCEEDED' ? sum + amountVnd : sum;
    }
    const isOfOrder = refundOf === 'DEPOSIT' || refundOf === 'BALANCE';
    const counts = status === 'SUCCEEDED' || status === 'PENDING';
    return isOfOrder && counts ? sum - ofOrder(payment) : sum;
  }, 0n);
}

/** What a refund takes from the money of the order. */
export function ofOrder({
  amountVnd,
  feeBackVnd = 0n,
}: Pick<Paid, 'amountVnd' | 'feeBackVnd'>): bigint {
  return amountVnd - feeBackVnd;
}

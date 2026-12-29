import type { OrderPaymentStatus, OrderPaymentType } from '@app/contracts';

interface Paid {
  readonly type: OrderPaymentType;
  readonly status: OrderPaymentStatus;
  readonly amountVnd: bigint;
  /** Of a REFUND: what kind of payment it gives back. */
  readonly refundOf?: OrderPaymentType;
}

/**
 * What can still go back: DEPOSIT and BALANCE that came in, minus refunds that are done or open
 * (section 4 of the Ordering document). A fee of a claim is counted by its own refund.
 */
export function refundableOf(payments: readonly Paid[]): bigint {
  return payments.reduce((sum, { type, status, amountVnd, refundOf }) => {
    if (type === 'DEPOSIT' || type === 'BALANCE') {
      return status === 'SUCCEEDED' ? sum + amountVnd : sum;
    }
    const isOfOrder = refundOf === 'DEPOSIT' || refundOf === 'BALANCE';
    const counts = status === 'SUCCEEDED' || status === 'PENDING';
    return isOfOrder && counts ? sum - amountVnd : sum;
  }, 0n);
}

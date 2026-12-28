import type { OrderStatus } from '@app/contracts';
import { refundableOf } from '../../shared/domain/refundable';

/** What a new refund can be at most, besides one that a cancel agrees on. */
export function refundLimit({
  status,
  totalVnd,
  payments,
}: {
  readonly status: OrderStatus;
  readonly totalVnd: bigint;
  readonly payments: Parameters<typeof refundableOf>[0];
}): bigint {
  const left = refundableOf(payments);
  if (status === 'REFUND_PENDING') return left;
  // Everything went back, or the customer agreed that the rest stays.
  if (status === 'CANCELLED') return 0n;
  // The order goes on: only what is more than it costs.
  return left > totalVnd ? left - totalVnd : 0n;
}

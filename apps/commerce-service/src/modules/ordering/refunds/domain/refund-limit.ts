import type { OrderStatus } from '@app/contracts';
import { refundableOf } from '../../shared/domain/refundable';

/** What a new refund can be at most, besides one that a cancel agrees on. */
export function refundLimit({
  status,
  totalVnd,
  payments,
  returnedVnd = 0n,
}: {
  readonly status: OrderStatus;
  readonly totalVnd: bigint;
  readonly payments: Parameters<typeof refundableOf>[0];
  /** Went back, or is about to, for rings that were given back: the order costs that much less. */
  readonly returnedVnd?: bigint;
}): bigint {
  const left = refundableOf(payments);
  if (status === 'REFUND_PENDING') return left;
  // Everything went back, or the customer agreed that the rest stays.
  if (status === 'CANCELLED') return 0n;
  // The order goes on: only what is more than it costs.
  const costsVnd = totalVnd - returnedVnd;
  return left > costsVnd ? left - costsVnd : 0n;
}

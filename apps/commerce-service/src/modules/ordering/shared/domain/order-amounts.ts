import type { OrderAmounts } from '@app/contracts';

/** A part of the rings, rounded up; the delivery fee is never in it (ORD-05). */
export function depositOf(ringsVnd: bigint, percent: number): bigint {
  return (ringsVnd * BigInt(percent) + 99n) / 100n;
}

/** Section 4 of the Ordering document. Never stored (ORD-13). */
export function orderAmounts({
  ringsVnd,
  deliveryFeeVnd,
  extraFeeVnd = 0n,
  depositVnd,
  paidVnd = 0n,
  returnedVnd = 0n,
}: {
  readonly ringsVnd: bigint;
  readonly deliveryFeeVnd: bigint;
  readonly extraFeeVnd?: bigint;
  readonly depositVnd: bigint;
  readonly paidVnd?: bigint;
  /** Went back for rings that were given back after the handover: nobody has to pay it again. */
  readonly returnedVnd?: bigint;
}): OrderAmounts {
  const totalVnd = ringsVnd + deliveryFeeVnd + extraFeeVnd;
  return {
    ringsVnd: String(ringsVnd),
    deliveryFeeVnd: String(deliveryFeeVnd),
    extraFeeVnd: String(extraFeeVnd),
    totalVnd: String(totalVnd),
    depositVnd: String(depositVnd),
    paidVnd: String(paidVnd),
    remainingVnd: String(totalVnd - returnedVnd - paidVnd),
  };
}

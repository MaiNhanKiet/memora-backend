import type { DeliveryState } from '@app/contracts';

const OFFERED: ReadonlySet<DeliveryState> = new Set(['PROPOSED', 'HOLD']);

/** A delivery is or was booked: a day that is only proposed or held is not. Without those cancelled. */
export function wasBooked(
  deliveries: readonly { readonly status: DeliveryState }[],
): boolean {
  return deliveries.some(({ status }) => !OFFERED.has(status));
}

/**
 * The balance is paid (ORD-16) or a delivery was booked (FUL-13): how the customer gets the rings, the
 * address and the fee do not change any more.
 */
export function isWayLocked(
  payments: readonly { readonly type: string; readonly status: string }[],
  deliveries: Parameters<typeof wasBooked>[0],
): boolean {
  return (
    payments.some(
      ({ type, status }) => type === 'BALANCE' && status === 'SUCCEEDED',
    ) || wasBooked(deliveries)
  );
}

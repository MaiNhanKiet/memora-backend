import { wasBooked } from '../../shared/domain/delivery-progress';
import type { StoredOrder } from '../../shared/domain/stored-order';

const OPEN: ReadonlySet<string> = new Set([
  'PENDING_DEPOSIT',
  'PROCESSING',
  'READY_FOR_FULFILLMENT',
]);

/** The way to receive can change until the balance is paid (ORD-16) or a delivery is booked (FUL-13). */
export function isFulfillmentOpen({
  status,
  payments,
  deliveries,
}: {
  readonly status: string;
  readonly payments: readonly Pick<
    StoredOrder['payments'][number],
    'type' | 'status'
  >[];
  readonly deliveries: Parameters<typeof wasBooked>[0];
}): boolean {
  return (
    OPEN.has(status) &&
    !payments.some(
      (payment) => payment.type === 'BALANCE' && payment.status === 'SUCCEEDED',
    ) &&
    !wasBooked(deliveries)
  );
}

interface Way {
  readonly method: string;
  readonly address?: { readonly lat: number; readonly lng: number };
}

/** Only the recipient, the note or how the place is written changes: the day and the fee stay. */
export function isSameWay(now: Way, next: Way): boolean {
  return (
    now.method === next.method &&
    now.address?.lat === next.address?.lat &&
    now.address?.lng === next.address?.lng
  );
}

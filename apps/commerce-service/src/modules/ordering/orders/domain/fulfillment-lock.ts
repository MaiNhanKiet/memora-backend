import type { StoredOrder } from '../../shared/domain/stored-order';

const OPEN: ReadonlySet<string> = new Set([
  'PENDING_DEPOSIT',
  'PROCESSING',
  'READY_FOR_FULFILLMENT',
]);

/** The way to receive can change until the balance is paid (ORD-16). */
export function isFulfillmentOpen({
  status,
  payments,
}: {
  readonly status: string;
  readonly payments: readonly Pick<
    StoredOrder['payments'][number],
    'type' | 'status'
  >[];
}): boolean {
  return (
    OPEN.has(status) &&
    !payments.some(
      (payment) => payment.type === 'BALANCE' && payment.status === 'SUCCEEDED',
    )
  );
}

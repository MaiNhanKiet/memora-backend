import type { Prisma } from '../../../../../../generated/prisma/client';
import type { FailedAttempt } from '../delivery-attempts';

export interface StoredFailedAttempt extends FailedAttempt {
  readonly attemptNo: number;
  /** A STORE_RETURN_RECEIVE was recorded after the failure (the parcel is back in the Store). */
  readonly returnedToStore: boolean;
}

export interface OrderFailedAttempts {
  /** The order's newest sale delivery attempt, failed or not. */
  readonly latestDeliveryId: string | undefined;
  /** Attempts with a recorded DELIVERY_FAILED_ATTEMPT (a real failed physical attempt), newest first. */
  readonly attempts: readonly StoredFailedAttempt[];
}

/**
 * The failed sale delivery attempts of an order (B10), read with the caller's client. Pass the
 * open transaction that holds the order lock, so the count cannot change under the decision.
 */
export async function readFailedAttempts(
  db: Pick<Prisma.TransactionClient, 'deliveries'>,
  orderId: string,
): Promise<OrderFailedAttempts> {
  const rows = await db.deliveries.findMany({
    where: { order_id: orderId, claim_id: null },
    orderBy: { attempt_no: 'desc' },
    select: {
      id: true,
      attempt_no: true,
      failure_reason: true,
      attempt_counted: true,
      fault_confirmed_at: true,
      fulfillment_events: {
        where: {
          event_type: {
            in: ['DELIVERY_FAILED_ATTEMPT', 'STORE_RETURN_RECEIVE'],
          },
        },
        select: { event_type: true, created_at: true },
      },
    },
  });
  const attempts = rows.flatMap((row): StoredFailedAttempt[] => {
    const failures = row.fulfillment_events
      .filter(({ event_type }) => event_type === 'DELIVERY_FAILED_ATTEMPT')
      .map(({ created_at }) => created_at.getTime());
    if (failures.length === 0) return [];
    const firstFailure = Math.min(...failures);
    return [
      {
        deliveryId: row.id,
        attemptNo: row.attempt_no,
        failureReason: row.failure_reason ?? undefined,
        attemptCounted: row.attempt_counted,
        faultReviewed: row.fault_confirmed_at !== null,
        returnedToStore: row.fulfillment_events.some(
          ({ event_type, created_at }) =>
            event_type === 'STORE_RETURN_RECEIVE' &&
            created_at.getTime() > firstFailure,
        ),
      },
    ];
  });
  return { latestDeliveryId: rows[0]?.id, attempts };
}

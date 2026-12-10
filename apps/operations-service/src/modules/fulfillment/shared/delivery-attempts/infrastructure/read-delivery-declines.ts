import type { Prisma } from '../../../../../../generated/prisma/client';

/** The customer's answer to a D-1 window notice (one event per answer). */
export const DELIVERY_WINDOW_RESPONSE = 'DELIVERY_WINDOW_RESPONSE';

/**
 * 04b: NOT_AVAILABLE answers of the order that removed its booking (payload
 * `deliveryUnscheduled: true`). An answer recorded while the trip was already released did not
 * remove anything and does not count. Pass the transaction that holds the order lock.
 */
export function countDeliveryDeclines(
  db: Pick<Prisma.TransactionClient, 'fulfillment_events'>,
  orderId: string,
): Promise<number> {
  return db.fulfillment_events.count({
    where: {
      order_id: orderId,
      event_type: DELIVERY_WINDOW_RESPONSE,
      payload_json: { path: ['deliveryUnscheduled'], equals: true },
    },
  });
}

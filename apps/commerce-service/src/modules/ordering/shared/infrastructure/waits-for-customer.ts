import { Prisma } from '../../../../../generated/prisma/client';

/**
 * Of an order `o`: its rings are in the store and no delivery is booked. A day that is only proposed or
 * held can still end.
 */
export const WAITS_FOR_CUSTOMER = Prisma.sql`(
  o.status = 'READY_FOR_FULFILLMENT' AND NOT EXISTS (
    SELECT 1 FROM fulfillment.deliveries d
    WHERE d.order_id = o.id AND (
      d.status IN ('BOOKED', 'OUT_FOR_DELIVERY', 'DELIVERED')
      OR (d.status IN ('FAILED', 'REJECTED') AND d.returned_at IS NULL))))`;

/** Of an order `o`: the customer chose the store, or only the store hands it over (`isStoreOnly`). */
export const isCollected = (maxFailures: number) => Prisma.sql`(
  o.fulfillment_method = 'STORE_PICKUP' OR (
    SELECT count(*) FROM fulfillment.deliveries d
    WHERE d.order_id = o.id AND d.status IN ('FAILED', 'REJECTED')
      AND d.fault_party = 'CUSTOMER') >= ${maxFailures})`;

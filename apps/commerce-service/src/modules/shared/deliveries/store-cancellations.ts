import { Prisma } from '../../../../generated/prisma/client';
import type { V3Client } from '../v3-client';
import { dayOf } from './delivery-days';

/** The audit row of a booked day that a Manager took back. */
export const CANCELLED_BY_STORE = 'DELIVERY_CANCELLED_BY_STORE';

/**
 * The day (`YYYY-MM-DD`) of each order whose last delivery is one that the store cancelled. A day that is only
 * proposed or held, or that the customer gave up, does not count.
 */
export async function daysCancelledByStore(
  db: V3Client,
  orderIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (!orderIds.length) return new Map();
  const rows = await db.$queryRaw<
    { order_id: string; status: string; delivery_date: Date }[]
  >`
    SELECT DISTINCT ON (d.order_id) d.order_id, d.status, d.delivery_date
    FROM fulfillment.deliveries d
    WHERE d.order_id IN (${Prisma.join(orderIds.map((id) => Prisma.sql`${id}::uuid`))})
      AND (d.status NOT IN ('PROPOSED', 'HOLD', 'CANCELLED') OR (
        d.status = 'CANCELLED' AND EXISTS (
          SELECT 1 FROM platform.audit_events a
          WHERE a.entity_type = 'deliveries' AND a.entity_id = d.id
            AND a.action = ${CANCELLED_BY_STORE})))
    ORDER BY d.order_id, d.created_at DESC, d.id DESC`;
  return new Map(
    rows
      .filter(({ status }) => status === 'CANCELLED')
      .map((row) => [row.order_id, dayOf(row.delivery_date)]),
  );
}

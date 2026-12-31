import { Prisma } from '../../../../../generated/prisma/client';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { DAY_MS } from '../../../shared/reminder-days';
import { WAITS_FOR_CUSTOMER } from './waits-for-customer';

const TERMS_ACCEPTED = 'ORDER_TERMS_ACCEPTED';

/** The number of days the customer agreed to stays with the order when the setting changes. */
export async function recordTerms(
  tx: Prisma.TransactionClient,
  order: {
    readonly orderId: string;
    readonly customerId: string;
    readonly unclaimedDays: number;
  },
): Promise<void> {
  await recordAudit(tx, {
    actorUserId: order.customerId,
    action: TERMS_ACCEPTED,
    entityType: 'orders',
    entityId: order.orderId,
    changes: { unclaimed_order_days: [null, order.unclaimedDays] },
  });
}

/**
 * From when the store may cancel an order nobody comes for and keep its deposit. Every event of the order,
 * its deliveries and its requests starts the days again. Absent: the customer did not agree to it, or the
 * order does not wait for them.
 */
export async function depositKeepableFrom(
  db: Prisma.TransactionClient,
  orderId: string,
): Promise<Date | undefined> {
  const [row] = await db.$queryRaw<{ days: number; since: Date }[]>`
    SELECT (t.changes -> 'unclaimed_order_days' ->> 1)::int AS days, (
      SELECT max(a.created_at) FROM platform.audit_events a
      WHERE (a.entity_type = 'orders' AND a.entity_id = o.id)
        OR (a.entity_type = 'deliveries' AND a.entity_id IN (
          SELECT d.id FROM fulfillment.deliveries d WHERE d.order_id = o.id))
        OR (a.entity_type = 'delivery_requests' AND a.entity_id IN (
          SELECT r.id FROM fulfillment.delivery_requests r
          WHERE r.order_id = o.id))
    ) AS since
    FROM ordering.orders o
    JOIN platform.audit_events t ON t.entity_type = 'orders'
      AND t.entity_id = o.id AND t.action = ${TERMS_ACCEPTED}
    WHERE o.id = ${orderId}::uuid AND ${WAITS_FOR_CUSTOMER}
      AND NOT EXISTS (
        SELECT 1 FROM fulfillment.delivery_requests r
        WHERE r.order_id = o.id AND r.status = 'PENDING')
    LIMIT 1`;
  return row && new Date(row.since.getTime() + row.days * DAY_MS);
}

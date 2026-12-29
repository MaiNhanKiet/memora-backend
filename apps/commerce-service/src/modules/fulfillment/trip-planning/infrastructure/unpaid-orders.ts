import type { orders } from '../../../../../generated/prisma/client';
import { remainingOf } from '../../../shared/orders/remaining';
import type { V3Client } from '../../../shared/v3-client';

/** The ids of those that are not paid in full. */
export async function readUnpaid(
  db: V3Client,
  rows: readonly orders[],
): Promise<ReadonlySet<string>> {
  const payments = await db.payments.findMany({
    where: { order_id: { in: rows.map(({ id }) => id) } },
  });
  const unpaid = new Set<string>();
  for (const order of rows) {
    const own = payments.filter(({ order_id }) => order_id === order.id);
    if ((await remainingOf(db, { order, payments: own })) > 0n) {
      unpaid.add(order.id);
    }
  }
  return unpaid;
}

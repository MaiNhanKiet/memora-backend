import type { ErrorReason } from '@app/common';
import { TRIP_REASONS } from '@app/contracts';
import type { orders } from '../../../../../generated/prisma/client';
import { remainingOf } from '../../../shared/orders/remaining';
import { Refusal } from '../../../shared/refusal';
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

/** Only finished rings that are paid in full leave the store. What is wrong is told for all orders. */
export async function requireReady(
  db: V3Client,
  rows: readonly orders[],
): Promise<void> {
  const unpaid = await readUnpaid(db, rows);
  const problems = rows.flatMap((order): ErrorReason[] => {
    const isReady = order.status === 'READY_FOR_FULFILLMENT';
    if (isReady && !unpaid.has(order.id)) return [];
    return [
      {
        code: TRIP_REASONS.ORDER_NOT_READY,
        message: isReady
          ? `Đơn ${order.order_code} chưa được thanh toán đủ.`
          : `Đơn ${order.order_code} chưa sẵn sàng giao.`,
        field: order.order_code,
      },
    ];
  });
  if (problems.length) {
    throw new Refusal(TRIP_REASONS.ORDER_NOT_READY, problems);
  }
}

import type {
  orders,
  payments,
  Prisma,
} from '../../../../generated/prisma/client';

/**
 * The order and then its payments, held until the transaction ends. Everything that changes an order
 * or the work on its rings starts here; `lockStock` says which locks follow, in which order.
 */
export async function lockOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<{ order: orders; payments: payments[] }> {
  await tx.$queryRaw`
    SELECT id FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
  await tx.$queryRaw`
    SELECT id FROM ordering.payments WHERE order_id = ${orderId}::uuid
    ORDER BY id FOR UPDATE`;
  const order = await tx.orders.findUniqueOrThrow({ where: { id: orderId } });
  const rows = await tx.payments.findMany({ where: { order_id: orderId } });
  return { order, payments: rows };
}

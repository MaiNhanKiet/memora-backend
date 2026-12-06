import type { Prisma } from '../../../../../generated/prisma/client';

export const ORDER_PAYMENT_ACTION_CHANNEL = 'order_payment_actions';
export const P1_PAYMENT_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function notifyOrderPaymentAction(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_notify(${ORDER_PAYMENT_ACTION_CHANNEL}, '')`;
}

export async function scheduleOrderPaymentAction(
  tx: Prisma.TransactionClient,
  orderId: string,
  status: 'AWAITING_P1' | 'AWAITING_P2',
  runAt: Date,
  restart = false,
) {
  const result = await tx.orders.updateMany({
    where: { id: orderId, status },
    data: {
      payment_action_run_at: runAt,
      payment_action_claim_id: null,
      ...(restart && { payment_action_retry_count: 0 }),
    },
  });
  if (result.count) await notifyOrderPaymentAction(tx);
}

export async function wakeOrderPaymentForStone(
  tx: Prisma.TransactionClient,
  ringItemId: string,
  certifiedGemstoneId: string,
) {
  const changed = await tx.$executeRaw`
    UPDATE ordering.orders AS orders
    SET payment_action_run_at = clock_timestamp(), payment_action_claim_id = NULL,
        payment_action_retry_count = 0
    FROM ordering.ring_items AS ring, ordering.ring_item_version_gemstones AS gem
    WHERE ring.id = ${ringItemId}::uuid
      AND orders.id = ring.order_id
      AND gem.ring_item_version_id = ring.current_version_id
      AND gem.certified_gemstone_id = ${certifiedGemstoneId}::uuid
      AND orders.status IN ('AWAITING_P1', 'AWAITING_P2')
  `;
  if (changed) await notifyOrderPaymentAction(tx);
}

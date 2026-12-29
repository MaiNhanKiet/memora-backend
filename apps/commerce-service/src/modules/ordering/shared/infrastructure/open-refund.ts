import type { Prisma } from '../../../../../generated/prisma/client';

// A claim opens a refund for a ring the same way.
export { openRefund, toStored } from '../../../shared/refunds/open-refund';

/** The refund a cancel agreed on. When it is paid the order is over, whatever the customer left. */
export async function agreedRefundId(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<string | undefined> {
  const opened = await tx.audit_events.findMany({
    where: {
      entity_type: 'orders',
      entity_id: orderId,
      action: 'ORDER_REFUND_OPENED',
    },
    select: { changes: true },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  for (const { changes } of opened) {
    const { refund_id, limit_vnd } = changes as {
      refund_id: [null, string];
      limit_vnd?: unknown;
    };
    if (limit_vnd === undefined) return refund_id[1];
  }
  return undefined;
}

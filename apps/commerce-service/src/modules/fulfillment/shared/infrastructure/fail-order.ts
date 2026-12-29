import type { orders, Prisma } from '../../../../../generated/prisma/client';
import { recordAudit } from '../../../shared/audit-trail/record-audit';

/** Nobody gets the rings before a Manager has decided what happens to them (FUL-10). The order is locked. */
export async function failOrder(
  tx: Prisma.TransactionClient,
  order: orders,
  { actorUserId, now }: { readonly actorUserId: string; readonly now: Date },
): Promise<void> {
  await tx.orders.update({
    where: { id: order.id },
    data: { status: 'DELIVERY_FAILED', updated_at: now },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'ORDER_DELIVERY_FAILED',
    entityType: 'orders',
    entityId: order.id,
    changes: { status: [order.status, 'DELIVERY_FAILED'] },
  });
}

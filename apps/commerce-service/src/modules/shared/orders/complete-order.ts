import type { orders, Prisma } from '../../../../generated/prisma/client';
import { recordAudit } from '../audit-trail/record-audit';
import { addMonths } from '../vietnam-day';

/**
 * The customer has the rings: the order is COMPLETED and the warranty of every ring starts. The order is
 * locked and paid in full. Gives the end of the warranty.
 */
export async function completeOrder(
  tx: Prisma.TransactionClient,
  {
    order,
    warrantyMonths,
    actorUserId,
    recipientName,
    checkedBy,
    note,
    now,
  }: {
    readonly order: orders;
    /** `warranty_months` of the settings. */
    readonly warrantyMonths: number;
    /** Who handed the rings over. */
    readonly actorUserId: string;
    /** Who received them. */
    readonly recipientName: string;
    /** How the staff of the store knew them. A shipper always has the code. */
    readonly checkedBy?: 'PICKUP_CODE' | 'STAFF';
    readonly note?: string;
    readonly now: Date;
  },
): Promise<Date> {
  const warrantyUntil = addMonths(now, warrantyMonths);
  await tx.orders.update({
    where: { id: order.id },
    data: { status: 'COMPLETED', completed_at: now, updated_at: now },
  });
  await tx.ring_items.updateMany({
    where: { order_id: order.id },
    data: { warranty_expires_at: warrantyUntil, updated_at: now },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'ORDER_COMPLETED',
    entityType: 'orders',
    entityId: order.id,
    changes: {
      status: [order.status, 'COMPLETED'],
      received_by: [null, recipientName],
      warranty_expires_at: [null, warrantyUntil.toISOString()],
      ...(checkedBy && { checked_by: [null, checkedBy] }),
      ...(note && { note: [null, note] }),
    },
  });
  return warrantyUntil;
}

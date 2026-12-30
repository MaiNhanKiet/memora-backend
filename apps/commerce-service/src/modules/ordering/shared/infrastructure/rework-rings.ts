import { ORDER_REASONS } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';

type Transaction = Prisma.TransactionClient;

/** In the order of their numbers, or why it cannot be. `takesAll`: every ring, whatever was asked. */
export async function ringsToRework(
  tx: Transaction,
  {
    orderId,
    ringItemIds,
    takesAll = false,
  }: {
    readonly orderId: string;
    readonly ringItemIds: readonly string[];
    readonly takesAll?: boolean;
  },
): Promise<string[] | string> {
  const rings = await tx.ring_items.findMany({
    where: { order_id: orderId },
    select: { id: true },
    orderBy: { item_no: 'asc' },
  });
  const known = rings.map(({ id }) => id);
  if (ringItemIds.length === 0) {
    return known.length === 1 || takesAll
      ? known
      : ORDER_REASONS.REWORK_RINGS_REQUIRED;
  }
  const asked = known.filter((id) => ringItemIds.includes(id));
  if (asked.length !== ringItemIds.length) return ORDER_REASONS.RING_NOT_FOUND;
  return takesAll ? known : asked;
}

/**
 * They keep their parts and their serial number: Production gives them out once more. `isNew`: they are
 * made again and get another number at the quality check.
 */
export async function sendBackToWork(
  tx: Transaction,
  rings: readonly string[],
  { isNew = false, now }: { readonly isNew?: boolean; readonly now: Date },
): Promise<void> {
  if (rings.length === 0) return;
  const { count } = await tx.ring_items.updateMany({
    where: { id: { in: [...rings] }, status: 'QC_PASSED' },
    data: {
      status: 'PREPARING',
      ...(isNew && { serial_no: null }),
      updated_at: now,
    },
  });
  if (count !== rings.length) {
    throw new Error('A ring of a finished order was not finished');
  }
}

/** What was decided last with this action, to see whether the same is asked twice. */
export async function lastDecision(
  tx: Transaction,
  orderId: string,
  action: string,
): Promise<unknown> {
  const last = await tx.audit_events.findFirst({
    where: { entity_type: 'orders', entity_id: orderId, action },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { changes: true },
  });
  return last?.changes ?? undefined;
}

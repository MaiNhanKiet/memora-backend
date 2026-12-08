import type { Prisma } from '../../../../../generated/prisma/client';
import type { CancellationSuggestedCost } from '@app/contracts';

export const SUGGESTED_COST_CURRENCY = 'VND';
const MISSING_COST_NOTE =
  'Some issued materials have no recorded cost; their amount is 0 and must be added manually.';

/**
 * G07: cost of materials already issued to production for the order's rings and not returnable
 * to stock: allocations CONSUMED, or ALLOCATED to an attempt that is not released on cancellation
 * (`unusedAttemptIds` are the not-started attempts, whose allocations the cancel releases).
 * Labour is not included; the Manager adds it with evidence. Read only.
 */
export async function readSuggestedCost(
  db: Prisma.TransactionClient,
  orderId: string,
  unusedAttemptIds: readonly string[],
): Promise<CancellationSuggestedCost> {
  const rows = await db.allocations.findMany({
    where: {
      ring_items: { order_id: orderId },
      OR: [
        { status: 'CONSUMED' },
        {
          status: 'ALLOCATED',
          production_attempt_id: { not: null, notIn: [...unusedAttemptIds] },
        },
      ],
    },
    orderBy: { created_at: 'asc' },
    select: {
      stock_lot_id: true,
      certified_gemstone_id: true,
      quantity: true,
      stock_lots: { select: { unit_cost: true } },
      certified_gemstones: { select: { purchase_cost: true } },
      inventory_movements: {
        where: {
          movement_type: { in: ['CONSUME', 'ALLOCATE'] },
          unit_cost_snapshot: { not: null },
        },
        orderBy: { occurred_at: 'desc' },
        take: 1,
        select: { unit_cost_snapshot: true },
      },
    },
  });
  const grouped = new Map<string, CancellationSuggestedCost['items'][number]>();
  let missing = false;
  for (const row of rows) {
    const kind = row.stock_lot_id ? 'STOCK_LOT' : 'CERTIFIED_GEMSTONE';
    const id = row.stock_lot_id ?? row.certified_gemstone_id;
    if (!id) continue;
    const cost =
      row.inventory_movements[0]?.unit_cost_snapshot ??
      (kind === 'STOCK_LOT'
        ? row.stock_lots?.unit_cost
        : row.certified_gemstones?.purchase_cost) ??
      undefined;
    const unitCost = cost?.toNumber();
    if (unitCost === undefined) missing = true;
    const key = `${kind}:${id}:${unitCost ?? ''}`;
    const known = grouped.get(key);
    const quantity = (known?.quantity ?? 0) + row.quantity;
    grouped.set(key, {
      kind,
      id,
      quantity,
      ...(unitCost !== undefined && { unitCost }),
      amount: Math.round((unitCost ?? 0) * quantity * 100) / 100,
    });
  }
  const items = [...grouped.values()];
  return {
    amount:
      Math.round(items.reduce((sum, item) => sum + item.amount, 0) * 100) / 100,
    currency: SUGGESTED_COST_CURRENCY,
    items,
    ...(missing && { note: MISSING_COST_NOTE }),
  };
}

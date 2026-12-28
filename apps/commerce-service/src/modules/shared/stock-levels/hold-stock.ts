import { Prisma } from '../../../../generated/prisma/client';
import type { V3Client } from '../v3-client';
import { planHolds, type PartNeed } from './plan-holds';

type Transaction = Prisma.TransactionClient;

/**
 * Parts of a ring, as `c`, that a stock lot has to cover and none does completely. A blank from the
 * workshop is not one of them: it never keeps the stones waiting. "Waits for stock" is this
 * question everywhere, it is stored nowhere.
 */
export const MISSING_STOCK = Prisma.sql`
  c.component_type <> 'CUSTOM_BLANK'
  AND c.quantity > (
    SELECT coalesce(sum(a.quantity), 0) FROM inventory.stock_allocations a
    WHERE a.ring_item_component_id = c.id AND a.status IN ('RESERVED', 'ISSUED'))`;

/**
 * One change of the stock at a time, until the transaction ends. Holding stock for a ring touches
 * lots of several SKUs, and receiving one lot can serve rings that need others: with one lock for
 * all of it nobody waits in a circle, and two deposits never see the same last stone.
 *
 * The order of all locks of an order, always the same: the order, its payment, its designs (by id),
 * then this one. What only changes the stock takes this one alone.
 */
export async function lockStock(tx: Transaction): Promise<void> {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended('inventory-stock', 0))`;
}

/**
 * Holds what these rings still need, the first ring first: the blank and all stones, or nothing of
 * that ring. The oldest lot is used first. The stock must be locked.
 */
export async function holdStock(
  tx: Transaction,
  ringItemIds: readonly string[],
  now: Date,
): Promise<void> {
  const needs = await missingParts(tx, ringItemIds);
  const skuIds = [...needs.values()].flat().map(({ skuId }) => skuId);
  if (skuIds.length === 0) return;
  const lots = await tx.stock_lots.findMany({
    where: {
      status: 'ACTIVE',
      OR: [
        { ring_variant_id: { in: skuIds } },
        { gemstone_id: { in: skuIds } },
      ],
    },
    orderBy: [{ received_at: 'asc' }, { id: 'asc' }],
  });
  const holds = planHolds(
    ringItemIds.map((id) => needs.get(id) ?? []),
    lots.map((lot) => ({
      lotId: lot.id,
      skuId: lot.ring_variant_id ?? lot.gemstone_id ?? '',
      available: lot.quantity_on_hand - lot.quantity_reserved,
    })),
  );
  if (holds.length === 0) return;
  await tx.stock_allocations.createMany({
    data: holds.map(({ componentId, lotId, quantity }) => ({
      ring_item_component_id: componentId,
      stock_lot_id: lotId,
      quantity,
      status: 'RESERVED',
      created_at: now,
      updated_at: now,
    })),
  });
  const perLot = new Map<string, number>();
  for (const { lotId, quantity } of holds) {
    perLot.set(lotId, (perLot.get(lotId) ?? 0) + quantity);
  }
  for (const [lotId, quantity] of perLot) {
    await tx.stock_lots.update({
      where: { id: lotId },
      data: { quantity_reserved: { increment: quantity }, updated_at: now },
    });
  }
}

/**
 * More of a SKU can be used: rings of paid orders that wait for it get theirs, the earliest deposit
 * first. The stock must be locked.
 */
export async function serveWaitingRings(
  tx: Transaction,
  skuId: string,
  now: Date,
): Promise<void> {
  const rings = await tx.$queryRaw<{ id: string }[]>`
    SELECT r.id FROM ordering.ring_items r
    JOIN ordering.orders o ON o.id = r.order_id AND o.status = 'PROCESSING'
    JOIN ordering.payments p
      ON p.order_id = o.id AND p.payment_type = 'DEPOSIT' AND p.status = 'SUCCEEDED'
    WHERE EXISTS (
      SELECT 1 FROM ordering.ring_item_components c
      WHERE c.ring_item_id = r.id
        AND coalesce(c.ring_variant_id, c.gemstone_id) = ${skuId}::uuid
        AND ${MISSING_STOCK})
    ORDER BY p.paid_at, o.id, r.item_no`;
  await holdStock(
    tx,
    rings.map(({ id }) => id),
    now,
  );
}

/** By ring id. A ring that waits for nothing is missing. */
export async function missingParts(
  client: V3Client,
  ringItemIds: readonly string[],
): Promise<Map<string, PartNeed[]>> {
  const rows = await client.ring_item_components.findMany({
    where: {
      ring_item_id: { in: [...ringItemIds] },
      component_type: { not: 'CUSTOM_BLANK' },
    },
    include: {
      stock_allocations: {
        where: { status: { in: ['RESERVED', 'ISSUED'] } },
        select: { quantity: true },
      },
    },
    orderBy: { id: 'asc' },
  });
  const needs = new Map<string, PartNeed[]>();
  for (const row of rows) {
    const held = row.stock_allocations.reduce((sum, a) => sum + a.quantity, 0);
    if (held >= row.quantity) continue;
    const need: PartNeed = {
      componentId: row.id,
      skuId: row.ring_variant_id ?? row.gemstone_id ?? '',
      quantity: row.quantity - held,
    };
    needs.set(row.ring_item_id, [...(needs.get(row.ring_item_id) ?? []), need]);
  }
  return needs;
}

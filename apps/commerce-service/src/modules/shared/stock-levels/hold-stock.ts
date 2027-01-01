import { Prisma } from '../../../../generated/prisma/client';
import { RINGS_TO_MAKE } from '../claims/exchange-in-work';
import type { V3Client } from '../v3-client';
import { availableStock } from './available-stock';
import { releaseHeld, sumBy } from './move-stock';
import { planHolds, shortParts, type Hold, type PartNeed } from './plan-holds';
import { writeShortages, type ShortOrder } from './write-shortages';

type Transaction = Prisma.TransactionClient;

/**
 * Parts of a ring, as `c`, that a stock lot has to cover and none does completely. A blank from the
 * workshop is not one of them: it never keeps the stones waiting. "Waits for stock" is this
 * question everywhere, it is stored nowhere; `material_shortages` says what has to be bought.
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
 * then this one. What only changes the stock takes this one alone. The rows of `material_shortages`
 * belong to this lock too.
 */
export async function lockStock(tx: Transaction): Promise<void> {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended('inventory-stock', 0))`;
}

/**
 * Call it after everything that changes the stock or what paid rings need; the stock must be locked.
 * Every ring of a paid order or of an agreed exchange that waits gets what it needs, the one that waits
 * longest first: the blank and all stones, or nothing of that ring. The oldest lot is used first. Then `material_shortages` says
 * what is still missing. Gives the orders with something newly missing, for `ShortageNotices`.
 *
 * `except`: a part of a ring does not get its pieces from this lot again.
 */
export async function serveWaitingRings(
  tx: Transaction,
  now: Date,
  except?: { readonly componentId: string; readonly lotId: string },
): Promise<ShortOrder[]> {
  const waiting = await waitingRings(tx);
  const rings = waiting.map((parts) =>
    parts.map((part) =>
      part.componentId === except?.componentId
        ? { ...part, exceptLotId: except.lotId }
        : part,
    ),
  );
  const lots = await openLots(tx, rings);
  const holds = planHolds(rings, lots);
  await reserve(tx, holds, now);
  return writeShortages(tx, shortParts(rings, lots, holds), now);
}

/**
 * What is held for an order and not issued yet is free again. The stock must be locked, and
 * `serveWaitingRings` follows.
 */
export function releaseStock(
  tx: Transaction,
  orderId: string,
  now: Date,
): Promise<void> {
  return releaseRings(tx, { order_id: orderId }, now);
}

/** The same for these rings only. */
export async function releaseRings(
  tx: Transaction,
  rings: Prisma.ring_itemsWhereInput,
  now: Date,
): Promise<void> {
  const held = await tx.stock_allocations.findMany({
    where: {
      status: 'RESERVED',
      ring_item_components: { ring_items: rings },
    },
  });
  await releaseHeld(tx, held, now);
}

/**
 * All of these stones for the repair of one ring, or nothing: false. A stone that a paid ring waits for is
 * not free. A ring that is repaired is never one of the waiting ones, so nobody else holds them for it.
 * The stock must be locked.
 */
export async function holdStones(
  tx: Transaction,
  stones: readonly PartNeed[],
  now: Date,
): Promise<boolean> {
  if (stones.length === 0) return true;
  const wanted = sumBy(stones, ({ skuId }) => skuId);
  const free = await unclaimedStones(tx, [...wanted.keys()]);
  if ([...wanted].some(([id, quantity]) => (free.get(id) ?? 0) < quantity)) {
    return false;
  }
  // Nothing when only a lot is left that must not be used.
  const holds = planHolds([stones], await openLots(tx, [stones]));
  await reserve(tx, holds, now);
  return holds.length > 0;
}

/** By gemstone id: free, and not needed by a paid ring that waits for something else. */
export async function unclaimedStones(
  client: V3Client,
  gemstoneIds: readonly string[],
): Promise<Map<string, number>> {
  const { gemstones } = await availableStock(client, { gemstoneIds });
  const left = new Map(gemstones);
  for (const { skuId, quantity } of (await waitingRings(client)).flat()) {
    const free = left.get(skuId);
    if (free !== undefined) left.set(skuId, free - quantity);
  }
  return left;
}

/** What the rings to make still need, the one that waits longest first (`RINGS_TO_MAKE`). */
async function waitingRings(client: V3Client): Promise<PartNeed[][]> {
  const rings = await client.$queryRaw<{ id: string }[]>`
    SELECT r.id FROM ordering.ring_items r
    JOIN ordering.orders o ON o.id = r.order_id
    ${RINGS_TO_MAKE}
    WHERE EXISTS (
      SELECT 1 FROM ordering.ring_item_components c
      WHERE c.ring_item_id = r.id AND ${MISSING_STOCK})
    ORDER BY made.since, o.id, r.item_no`;
  const needs = await missingParts(
    client,
    rings.map(({ id }) => id),
  );
  return rings.map(({ id }) => needs.get(id) ?? []);
}

/** By ring id. A ring that waits for nothing is missing. */
async function missingParts(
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

async function openLots(
  tx: Transaction,
  rings: readonly (readonly PartNeed[])[],
) {
  const skuIds = [...new Set(rings.flat().map(({ skuId }) => skuId))];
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
  return lots.map((lot) => ({
    lotId: lot.id,
    skuId: lot.ring_variant_id ?? lot.gemstone_id ?? '',
    available: lot.quantity_on_hand - lot.quantity_reserved,
  }));
}

async function reserve(
  tx: Transaction,
  holds: readonly Hold[],
  now: Date,
): Promise<void> {
  // A part that misses more pieces than before may still have some of the same lot to be issued. The
  // table allows one such row per part and lot.
  const held = await tx.stock_allocations.findMany({
    where: {
      status: 'RESERVED',
      ring_item_component_id: { in: holds.map((hold) => hold.componentId) },
    },
  });
  const rowOf = ({ componentId, lotId }: Hold) =>
    held.find(
      (row) =>
        row.ring_item_component_id === componentId &&
        row.stock_lot_id === lotId,
    );
  for (const hold of holds) {
    const row = rowOf(hold);
    if (!row) continue;
    await tx.stock_allocations.update({
      where: { id: row.id },
      data: { quantity: { increment: hold.quantity }, updated_at: now },
    });
  }
  const added = holds.filter((hold) => !rowOf(hold));
  await tx.stock_allocations.createMany({
    data: added.map(({ componentId, lotId, quantity }) => ({
      ring_item_component_id: componentId,
      stock_lot_id: lotId,
      quantity,
      status: 'RESERVED',
      created_at: now,
      updated_at: now,
    })),
  });
  for (const [lotId, quantity] of sumBy(holds, (hold) => hold.lotId)) {
    await tx.stock_lots.update({
      where: { id: lotId },
      data: { quantity_reserved: { increment: quantity }, updated_at: now },
    });
  }
}

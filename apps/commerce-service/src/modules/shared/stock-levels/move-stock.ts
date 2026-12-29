import type { Prisma } from '../../../../generated/prisma/client';

type Transaction = Prisma.TransactionClient;

/** Of a row of `stock_allocations`. */
export interface HeldPieces {
  readonly id: string;
  readonly stock_lot_id: string;
  readonly quantity: number;
}

interface Move {
  readonly actorUserId: string;
  readonly now: Date;
}

/*
 * What happens to pieces after `serveWaitingRings` held them (Inventory document, 4.2 and 4.3). The
 * stock must be locked, and `serveWaitingRings` follows whatever makes pieces free or missing.
 */

/** Free again, and never left the lot. */
export async function releaseHeld(
  tx: Transaction,
  held: readonly HeldPieces[],
  now: Date,
): Promise<void> {
  await setStatus(tx, held, 'RESERVED', 'RELEASED', now);
  for (const [lotId, quantity] of sumBy(held, (item) => item.stock_lot_id)) {
    await tx.stock_lots.update({
      where: { id: lotId },
      data: { quantity_reserved: { decrement: quantity }, updated_at: now },
    });
  }
}

/** Out of the lot, to the Jeweler. */
export async function issueHeld(
  tx: Transaction,
  held: readonly HeldPieces[],
  { actorUserId, now }: Move,
): Promise<void> {
  await setStatus(tx, held, 'RESERVED', 'ISSUED', now);
  for (const [lotId, quantity] of sumBy(held, (item) => item.stock_lot_id)) {
    await tx.stock_lots.update({
      where: { id: lotId },
      data: {
        quantity_on_hand: { decrement: quantity },
        quantity_reserved: { decrement: quantity },
        updated_at: now,
      },
    });
  }
  await tx.stock_movements.createMany({
    data: held.map((item) => ({
      stock_lot_id: item.stock_lot_id,
      allocation_id: item.id,
      movement_type: 'ISSUE',
      quantity_change: -item.quantity,
      performed_by_user_id: actorUserId,
      created_at: now,
    })),
  });
}

/** Still good, and back in the lot they came from. */
export async function returnIssued(
  tx: Transaction,
  issued: readonly HeldPieces[],
  { actorUserId, reason, now }: Move & { readonly reason: string },
): Promise<void> {
  await setStatus(tx, issued, 'ISSUED', 'RELEASED', now);
  for (const [lotId, quantity] of sumBy(issued, (item) => item.stock_lot_id)) {
    await tx.stock_lots.update({
      where: { id: lotId },
      data: { quantity_on_hand: { increment: quantity }, updated_at: now },
    });
  }
  await tx.stock_movements.createMany({
    data: issued.map((item) => ({
      stock_lot_id: item.stock_lot_id,
      allocation_id: item.id,
      movement_type: 'RETURN',
      quantity_change: item.quantity,
      reason,
      performed_by_user_id: actorUserId,
      created_at: now,
    })),
  });
}

/** Broken or used up. No movement: they left the stock when they were issued. */
export async function scrapIssued(
  tx: Transaction,
  issued: readonly HeldPieces[],
  now: Date,
): Promise<void> {
  await setStatus(tx, issued, 'ISSUED', 'SCRAPPED', now);
}

/** Some of an allocation: the row keeps the rest, a new one says what was scrapped. Gives its id. */
export async function scrapSomeIssued(
  tx: Transaction,
  issued: HeldPieces & { readonly ring_item_component_id: string },
  quantity: number,
  now: Date,
): Promise<string> {
  await tx.stock_allocations.update({
    where: { id: issued.id, status: 'ISSUED' },
    data: { quantity: { decrement: quantity }, updated_at: now },
  });
  const { id } = await tx.stock_allocations.create({
    data: {
      ring_item_component_id: issued.ring_item_component_id,
      stock_lot_id: issued.stock_lot_id,
      quantity,
      status: 'SCRAPPED',
      created_at: now,
      updated_at: now,
    },
    select: { id: true },
  });
  return id;
}

/** They were to be taken out of the ring, and never were. */
export async function keepScrapped(
  tx: Transaction,
  allocationIds: readonly string[],
  now: Date,
): Promise<void> {
  await tx.stock_allocations.updateMany({
    where: { id: { in: [...allocationIds] }, status: 'SCRAPPED' },
    data: { status: 'ISSUED', updated_at: now },
  });
}

export function sumBy<T extends { readonly quantity: number }>(
  items: readonly T[],
  keyOf: (item: T) => string,
): Map<string, number> {
  const sums = new Map<string, number>();
  for (const item of items) {
    sums.set(keyOf(item), (sums.get(keyOf(item)) ?? 0) + item.quantity);
  }
  return sums;
}

async function setStatus(
  tx: Transaction,
  items: readonly HeldPieces[],
  from: 'RESERVED' | 'ISSUED',
  to: 'ISSUED' | 'RELEASED' | 'SCRAPPED',
  now: Date,
): Promise<void> {
  const { count } = await tx.stock_allocations.updateMany({
    where: { id: { in: items.map(({ id }) => id) }, status: from },
    data: { status: to, updated_at: now },
  });
  // They were read under the lock of the stock: nobody else can have changed them.
  if (count !== items.length) throw new Error('The stock was not locked');
}

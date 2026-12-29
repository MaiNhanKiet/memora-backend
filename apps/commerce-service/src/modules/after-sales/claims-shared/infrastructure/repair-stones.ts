import type { Prisma } from '../../../../../generated/prisma/client';
import {
  scrapIssued,
  scrapSomeIssued,
} from '../../../shared/stock-levels/move-stock';

/** A place of a ring with what was ever put into it. */
interface Place {
  readonly quantity: number;
  readonly stock_allocations: readonly {
    readonly status: string;
    readonly quantity: number;
  }[];
}

/**
 * Stones that were taken out and not replaced, after a repair that was stopped. A ring from before the stock
 * was kept has no rows at all: nobody can say that it misses something.
 */
export function missingStones({ quantity, stock_allocations }: Place): number {
  const of = (status: string) =>
    stock_allocations.reduce(
      (sum, row) => (row.status === status ? sum + row.quantity : sum),
      0,
    );
  return of('SCRAPPED') > 0 ? Math.max(0, quantity - of('ISSUED')) : 0;
}

/**
 * Makes room in a ring for new stones: an empty place is filled first, and only as many old stones as
 * needed go. Gives the rows that say so. The stock must be locked.
 */
export async function takeOutStones(
  tx: Prisma.TransactionClient,
  stones: readonly {
    readonly componentId: string;
    readonly quantity: number;
  }[],
  now: Date,
): Promise<string[]> {
  const scrapped: string[] = [];
  for (const { componentId, quantity } of stones) {
    const place = await tx.ring_item_components.findUniqueOrThrow({
      where: { id: componentId },
      include: {
        stock_allocations: {
          where: { status: 'ISSUED' },
          orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        },
      },
    });
    const inside = place.stock_allocations.reduce(
      (sum, row) => sum + row.quantity,
      0,
    );
    let left = Math.max(0, inside + quantity - place.quantity);
    for (const row of place.stock_allocations) {
      if (left === 0) break;
      if (row.quantity <= left) {
        await scrapIssued(tx, [row], now);
        scrapped.push(row.id);
        left -= row.quantity;
      } else {
        scrapped.push(await scrapSomeIssued(tx, row, left, now));
        left = 0;
      }
    }
  }
  return scrapped;
}

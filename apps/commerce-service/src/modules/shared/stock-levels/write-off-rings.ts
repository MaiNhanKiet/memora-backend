import type { Prisma } from '../../../../generated/prisma/client';
import { lockStock } from './hold-stock';
import { describePart, issuedOfRings } from './issued-parts';
import { scrapIssued } from './move-stock';

/**
 * Nothing of these rings comes back into the stock: their parts and the blanks of the workshop are SCRAPPED,
 * once and for all. Their price and engravings stay, so the customer pays nothing for the ring that is made
 * again. `serveWaitingRings` follows. Gives what the audit log says about it.
 */
export async function writeOffRings(
  tx: Prisma.TransactionClient,
  rings: Prisma.ring_itemsWhereInput,
  { reason, now }: { readonly reason: string; readonly now: Date },
) {
  await lockStock(tx);
  const issued = await issuedOfRings(tx, rings);
  await scrapIssued(tx, issued, now);
  const blanks = await tx.custom_blank_orders.updateMany({
    where: { status: 'ISSUED', ring_item_components: { ring_items: rings } },
    data: { status: 'SCRAPPED', reason, updated_at: now },
  });
  const numbered = await tx.ring_items.findMany({
    where: rings,
    select: { serial_no: true },
    orderBy: { item_no: 'asc' },
  });
  return {
    serial_nos: numbered.map(({ serial_no }) => serial_no),
    parts_scrapped: issued.map(describePart),
    workshop_blanks_scrapped: blanks.count,
  };
}

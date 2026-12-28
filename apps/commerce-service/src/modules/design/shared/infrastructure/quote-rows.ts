import type { Prisma } from '../../../../../generated/prisma/client';

/** Writes down what every read already says (`quoteStatusAt`). The design must be locked. */
export async function expireQuotes(
  tx: Prisma.TransactionClient,
  designId: string,
  now: Date,
): Promise<void> {
  await tx.quotes.updateMany({
    where: {
      quote_requests: { ring_design_id: designId },
      status: { in: ['SENT', 'ACCEPTED'] },
      valid_until: { lt: now },
    },
    data: { status: 'EXPIRED' },
  });
}

/** A Custom ring leaves the cart: the customer may accept its quote again while it is in time. */
export async function releaseAcceptedQuote(
  tx: Prisma.TransactionClient,
  designId: string,
  now: Date,
): Promise<void> {
  await expireQuotes(tx, designId, now);
  await tx.quotes.updateMany({
    where: {
      quote_requests: { ring_design_id: designId },
      status: 'ACCEPTED',
    },
    data: { status: 'SENT', responded_at: null },
  });
}

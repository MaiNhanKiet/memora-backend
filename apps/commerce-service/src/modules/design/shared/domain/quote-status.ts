import type { QuoteStatus } from '@app/contracts';

/** `QUOTE_STATUSES` as stored, where a quote may still be open after its last moment. */
export function quoteStatusAt(
  stored: QuoteStatus,
  validUntil: Date,
  now: Date,
): QuoteStatus {
  const isOpen = stored === 'SENT' || stored === 'ACCEPTED';
  return isOpen && validUntil < now ? 'EXPIRED' : stored;
}

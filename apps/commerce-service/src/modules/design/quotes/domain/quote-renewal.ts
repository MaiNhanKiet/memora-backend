import { QUOTE_REASONS } from '@app/contracts';
import { quoteStatusAt } from '../../../shared/ring-designs/quote-status';
import { vietnamDate } from '../../../shared/vietnam-day';
import {
  whyNotQuotable,
  type QuoteRequest,
  type SentQuote,
} from './quote-request';

const DAY_MS = 24 * 60 * 60 * 1000;
/** After this many days a Manager looks at it again, even when nothing changed. */
const AUTOMATIC_DAYS = 30;

/** What the next quote takes over from the last one. Everything else is priced again. */
export interface RenewalTerms {
  readonly laborVnd: bigint;
  /** `YYYY-MM-DD` */
  readonly expectedCompletionDate: string;
}

/** The ring still takes as many days as when the last quote was sent. */
export function renewalTerms(last: SentQuote, now: Date): RenewalTerms {
  const days =
    (Date.parse(last.expectedCompletionDate) -
      Date.parse(vietnamDate(last.createdAt))) /
    DAY_MS;
  return {
    laborVnd: last.lines
      .filter(({ kind }) => kind === 'LABOR')
      .reduce((sum, { subtotalVnd }) => sum + BigInt(subtotalVnd), 0n),
    expectedCompletionDate: vietnamDate(
      new Date(now.getTime() + days * DAY_MS),
    ),
  };
}

/** Why the customer cannot ask for a new price instead of this quote; undefined when they can. */
export function whyNotRenewable(
  request: QuoteRequest,
  quoteId: string,
  now: Date,
): string | undefined {
  const refused = whyNotQuotable(request, now);
  if (refused) return refused;
  const [last] = request.quotes;
  return last?.id === quoteId &&
    quoteStatusAt(last.status, last.validUntil, now) === 'EXPIRED'
    ? undefined
    : QUOTE_REASONS.NOT_EXPIRED;
}

/** A workshop may ask for another amount or another time by now, which only a person can find out. */
export function needsManager(
  { approvedVariantId }: QuoteRequest,
  last: SentQuote,
  now: Date,
): boolean {
  return (
    approvedVariantId === undefined ||
    now.getTime() - last.validUntil.getTime() > AUTOMATIC_DAYS * DAY_MS
  );
}

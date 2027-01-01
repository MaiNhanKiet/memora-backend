import type { QuoteRequest } from '../domain/quote-request';

export const OVERDUE_QUOTES = Symbol('OVERDUE_QUOTES');

export interface OverdueQuotes {
  /** Requests that wait for the store since before this moment and were not told yet. */
  find(before: Date): Promise<string[]>;
  /** Writes down that it is told. Undefined: somebody acted meanwhile, or another process told it. */
  mark(requestId: string, before: Date): Promise<QuoteRequest | undefined>;
}

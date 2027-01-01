import type {
  AssessResult,
  CustomRingEstimate,
  QuoteStage,
  TechnicalSpec,
} from '@app/contracts';
import type { RingDesign } from '../../shared/domain/ring-design';
import type { QuoteRequest, QuoteTerms } from '../domain/quote-request';

export const QUOTE_REPOSITORY = Symbol('QUOTE_REPOSITORY');

/** The request after the change, or the code of why nothing was changed. */
export type QuoteChange = QuoteRequest | string;

export interface NewQuoteRequest {
  readonly customerId: string;
  /** Complete, and as it was when it was checked. */
  readonly design: RingDesign;
  readonly estimate: CustomRingEstimate;
  readonly customerNote?: string;
  /** Requests a customer may send in one day of Vietnam. */
  readonly dailyLimit: number;
}

export interface Assessment {
  readonly jewelerId: string;
  readonly result: AssessResult;
  /** Exactly for APPROVED. */
  readonly technicalSpec?: TechnicalSpec;
  /** Only for APPROVED. Absent: a workshop makes the blank. */
  readonly approvedVariantId?: string;
  readonly note?: string;
}

export interface NewQuote extends QuoteTerms {
  /** Who sends it, or who sent the quote it replaces. */
  readonly managerId: string;
  /** The customer asked for a new price instead of this quote, which is still the last one. */
  readonly renewal?: {
    readonly customerId: string;
    readonly quoteId: string;
  };
  /** The review the price was made for. */
  readonly reviewedAt?: Date;
}

/**
 * `design.quote_requests` and `design.quotes`. Each change locks the design, so a request, its quotes
 * and the design always agree. A quote past its last moment is written as EXPIRED by the next change.
 */
export interface QuoteRepository {
  findDesign(
    customerId: string,
    designId: string,
  ): Promise<RingDesign | undefined>;
  /** Newest version first. */
  listOfDesign(designId: string): Promise<QuoteRequest[]>;
  /** Those that wait for somebody first, then the oldest. */
  list(query: {
    readonly stage?: QuoteStage;
    readonly skip: number;
    readonly take: number;
  }): Promise<{ readonly items: QuoteRequest[]; readonly total: number }>;
  find(requestId: string): Promise<QuoteRequest | undefined>;
  /** The request of a quote of this customer. */
  findQuoted(
    customerId: string,
    quoteId: string,
  ): Promise<QuoteRequest | undefined>;

  create(request: NewQuoteRequest): Promise<QuoteChange>;
  cancel(customerId: string, requestId: string): Promise<QuoteChange>;
  /**
   * The design becomes this version again, except its name, to be worked on: a DRAFT, whatever came of the
   * request. In the cart it leaves the cart, and its accepted quote is open again.
   */
  restore(customerId: string, requestId: string): Promise<QuoteChange>;
  /** The design becomes this version again, except its name, and is in the cart. */
  accept(customerId: string, quoteId: string): Promise<QuoteChange>;
  reject(
    customerId: string,
    quoteId: string,
    reason: string | undefined,
  ): Promise<QuoteChange>;
  /** The request waits for a Manager again, because this quote expired. */
  askRenewal(customerId: string, quoteId: string): Promise<QuoteChange>;

  assess(requestId: string, assessment: Assessment): Promise<QuoteChange>;
  send(requestId: string, quote: NewQuote): Promise<QuoteChange>;
  returnToReview(
    requestId: string,
    managerId: string,
    reason: string,
  ): Promise<QuoteChange>;
}

import {
  DESIGN_REASONS,
  QUOTE_REASONS,
  type CustomRingEstimate,
  type DesignStatus,
  type PriceEstimateLine,
  type QuotePerson,
  type QuoteStage,
  type QuoteStatus,
  type TechnicalSpec,
} from '@app/contracts';
import { quoteStatusAt } from '../../../shared/ring-designs/quote-status';
import type { DesignedRing } from '../../shared/domain/ring-design';

/** `design.quote_requests.status` */
export type QuoteRequestStatus =
  'PENDING' | 'APPROVED' | 'NEEDS_CHANGES' | 'REJECTED' | 'CANCELLED';

export interface WorkshopCost {
  readonly supplierName: string;
  readonly blankCostVnd: bigint;
  readonly leadTimeDays: number;
}

/** What a Manager decided about one version. */
export interface QuoteTerms {
  /** Of one ring. */
  readonly priceVnd: bigint;
  readonly lines: readonly PriceEstimateLine[];
  readonly managerNote?: string;
  /** Exactly when the blank comes from a workshop (DES-17). */
  readonly workshop?: WorkshopCost;
  /** `YYYY-MM-DD` */
  readonly expectedCompletionDate: string;
  readonly validUntil: Date;
}

export interface SentQuote extends QuoteTerms {
  readonly id: string;
  readonly code: string;
  /** As stored: ask `quoteStatusAt` for the one of this moment. */
  readonly status: QuoteStatus;
  readonly reason?: string;
  readonly createdBy: QuotePerson;
  readonly createdAt: Date;
  readonly respondedAt?: Date;
}

/** One version of a Custom design, with everything decided about it. */
export interface QuoteRequest {
  readonly id: string;
  readonly designId: string;
  /** Its place among the requests of the design. */
  readonly versionNo: number;
  readonly customer: QuotePerson;
  /** Of the design as it is now. */
  readonly designStatus: DesignStatus;
  readonly quantity: number;
  /** The design as it was sent; it never changes (DES-05). */
  readonly ring: DesignedRing;
  readonly estimate?: CustomRingEstimate;
  readonly customerNote?: string;
  readonly status: QuoteRequestStatus;
  readonly technicalSpec?: TechnicalSpec;
  readonly approvedVariantId?: string;
  /** From the Jeweler; without `reviewedAt` it is why a Manager returned the request. */
  readonly note?: string;
  readonly reviewedBy?: QuotePerson;
  readonly reviewedAt?: Date;
  readonly createdAt: Date;
  /** Newest first. */
  readonly quotes: readonly SentQuote[];
}

export function stageOf({
  status,
  quotes,
}: Pick<QuoteRequest, 'status' | 'quotes'>): QuoteStage {
  if (quotes.length > 0) return 'QUOTED';
  if (status === 'PENDING') return 'WAITING_REVIEW';
  if (status === 'APPROVED') return 'WAITING_PRICE';
  return status;
}

/** Why a request cannot get a quote now; undefined when it can. */
export function whyNotQuotable(
  { status, designStatus, quotes }: QuoteRequest,
  now: Date,
): string | undefined {
  if (designStatus === 'ORDERED') return DESIGN_REASONS.ORDERED;
  if (status !== 'APPROVED') return QUOTE_REASONS.NOT_APPROVED;
  const hasOpenQuote = quotes.some((quote) => {
    const current = quoteStatusAt(quote.status, quote.validUntil, now);
    return current === 'SENT' || current === 'ACCEPTED';
  });
  return hasOpenQuote ? QUOTE_REASONS.ALREADY_OPEN : undefined;
}

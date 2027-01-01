// gRPC contracts of the V3 quotes of Custom rings, mirrors proto/design/v1/quote.proto.
// int64 is a string on the wire (`longs: String`).

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { CatalogIssue } from '../catalog/catalog.grpc';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';
import type { EngravingWave } from '../personalization/engraving.grpc';
import type { PriceEstimateLine } from '../pricing/pricing.grpc';
import type {
  CustomRingEstimate,
  Design,
  DesignRequest,
  DesignRing,
} from './design.grpc';

export const QUOTE_SERVICE_NAME = 'QuoteService';

/** Where a request is, in words for people. A request with a quote stays QUOTED. */
export const QUOTE_STAGES = [
  'WAITING_REVIEW',
  'WAITING_PRICE',
  'NEEDS_CHANGES',
  'REJECTED',
  'CANCELLED',
  'QUOTED',
] as const;
export type QuoteStage = (typeof QUOTE_STAGES)[number];

export const QUOTE_STATUSES = [
  'SENT',
  'ACCEPTED',
  'REJECTED',
  'EXPIRED',
  'CANCELLED',
] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const ASSESS_RESULTS = [
  'APPROVED',
  'NEEDS_CHANGES',
  'REJECTED',
] as const;
export type AssessResult = (typeof ASSESS_RESULTS)[number];

export const QUOTE_LIMITS = {
  /** Of a note to or from the customer. */
  NOTE_LENGTH: 1000,
  REASON_LENGTH: 500,
  SUPPLIER_LENGTH: 200,
  WEIGHT_G: 1000,
  MEASURE_MM: 100,
  LEAD_TIME_DAYS: 365,
  CRAFT_DAYS: 365,
  /** The same limit as the setting `quote_valid_days`. */
  VALID_DAYS: 90,
} as const;

export const QUOTE_REASONS = {
  /** 404: also for a request of somebody else. */
  REQUEST_NOT_FOUND: 'QUOTE_REQUEST_NOT_FOUND',
  /** 404: also for a quote of somebody else. */
  NOT_FOUND: 'QUOTE_NOT_FOUND',
  /** 404: the version has no sound wave in this zone. */
  WAVE_NOT_FOUND: 'QUOTE_WAVE_NOT_FOUND',
  /** 400 with details. */
  DATA_INVALID: 'QUOTE_DATA_INVALID',
  /** 412: a Preset has a price already. */
  CUSTOM_ONLY: 'QUOTE_CUSTOM_ONLY',
  /** 412 with details: the design is not complete. */
  DESIGN_INCOMPLETE: 'QUOTE_DESIGN_INCOMPLETE',
  /** 409: another version of the design waits for a Jeweler. */
  REQUEST_PENDING: 'QUOTE_REQUEST_PENDING',
  /** 409: a Jeweler already sent back this same ring. Change it first. */
  DESIGN_UNCHANGED: 'QUOTE_DESIGN_UNCHANGED',
  /** 409: the setting `quote_request_daily_limit`. */
  LIMIT_REACHED: 'QUOTE_REQUEST_LIMIT_REACHED',
  /** 409: it has a result or a quote. */
  NOT_CANCELLABLE: 'QUOTE_REQUEST_NOT_CANCELLABLE',
  /** 409: assessed or cancelled in the meantime. */
  NOT_PENDING: 'QUOTE_REQUEST_NOT_PENDING',
  /** 409: a Manager quotes only what a Jeweler approved. */
  NOT_APPROVED: 'QUOTE_REQUEST_NOT_APPROVED',
  /** 409: a request with a quote is not returned to the Jeweler. */
  ALREADY_QUOTED: 'QUOTE_REQUEST_QUOTED',
  /** 409: returned and approved again while the quote was written. */
  REQUEST_CHANGED: 'QUOTE_REQUEST_CHANGED',
  /** 409: the customer can still accept the quote it has, or did. */
  ALREADY_OPEN: 'QUOTE_ALREADY_OPEN',
  /** 412 with details: a price or stock is missing. */
  NOT_POSSIBLE: 'QUOTE_NOT_POSSIBLE',
  /** 412 with details: the approved blank cannot be used. */
  BLANK_NOT_USABLE: 'QUOTE_BLANK_NOT_USABLE',
  /** 409: rejected, cancelled, or accepted before a rejection. */
  NOT_OPEN: 'QUOTE_NOT_OPEN',
  /** 409 */
  EXPIRED: 'QUOTE_EXPIRED',
  /** 409: only the last quote of a version is renewed, and only once it expired. */
  NOT_EXPIRED: 'QUOTE_NOT_EXPIRED',
} as const;

/** The parts of a design a quote is about. */
export type QuotedDesign = Pick<
  Design,
  | 'name'
  | 'ringVariantId'
  | 'materialId'
  | 'materialName'
  | 'ringSizeId'
  | 'ringSizeCode'
  | 'changes'
  | 'glbScale'
  | 'stones'
  | 'engravings'
  | 'memoryEnabled'
  | 'glb'
  | 'ring'
>;

export interface Quote {
  quoteId: string;
  quoteCode: string;
  status: QuoteStatus;
  /** One ring. */
  priceVnd: string;
  lines?: PriceEstimateLine[];
  managerNote?: string;
  /** YYYY-MM-DD */
  expectedCompletionDate: string;
  validUntil: string;
  createdAt: string;
  respondedAt?: string;
}

/** One request as its customer sees it. */
export interface QuoteVersion {
  requestId: string;
  designId: string;
  versionNo: number;
  stage: QuoteStage;
  design: QuotedDesign;
  /** What the customer was told when sending it. */
  estimate?: CustomRingEstimate;
  customerNote?: string;
  /** Only for NEEDS_CHANGES and REJECTED. */
  reviewNote?: string;
  quotes?: Quote[];
  createdAt: string;
  /** Until when the store means to answer. Past it nothing closes. Absent: no answer is due. */
  respondBy?: string;
  /** Only for QUOTED: the newest quote is for a ring of these measures. They may differ from `design`. */
  approvedMeasures?: ApprovedMeasures;
}

/** The part of TechnicalSpec the customer may read. */
export type ApprovedMeasures = Pick<
  TechnicalSpec,
  'bandWidthMm' | 'bandThicknessMm' | 'faceWidthMm'
>;

export interface QuoteVersionListResponse {
  data?: QuoteVersion[];
}

export interface TechnicalSpec {
  weightG: number;
  bandWidthMm: number;
  bandThicknessMm: number;
  faceWidthMm?: number;
  /** Without waiting for a workshop. Absent in a review from before 2026-12-28. */
  craftDays?: number;
}

export interface QuotePerson {
  userId: string;
  fullName: string;
}

export interface ApprovedBlank {
  ringVariantId: string;
  ring?: DesignRing;
}

/** One request as a Jeweler sees it: never an amount or a supplier. */
export interface QuoteReview {
  requestId: string;
  designId: string;
  versionNo: number;
  stage: QuoteStage;
  customer: QuotePerson;
  design: QuotedDesign;
  quantity: number;
  customerNote?: string;
  technicalSpec?: TechnicalSpec;
  approvedBlank?: ApprovedBlank;
  reviewNote?: string;
  returnReason?: string;
  reviewedBy?: QuotePerson;
  reviewedAt?: string;
  createdAt: string;
  /** Until when the store means to answer. Past it nothing closes. Absent: no answer is due. */
  respondBy?: string;
}

export interface WorkshopQuote {
  supplierName: string;
  blankCostVnd: string;
  leadTimeDays: number;
}

export interface SentQuote {
  quote: Quote;
  workshopQuote?: WorkshopQuote;
  /** With EXPIRED: the customer asked for a new one. */
  reason?: string;
  createdBy: QuotePerson;
  /** Made when the customer asked for a new price. `createdBy` is who made the quote before it. */
  isAutomatic?: boolean;
}

/** What the next quote starts from when the customer asked for a new one. */
export interface QuoteRenewal {
  /** Zero is not on the wire. */
  laborVnd?: string;
  /** YYYY-MM-DD */
  expectedCompletionDate: string;
}

/** One request as a Manager sees it. */
export interface QuotePricing {
  review: QuoteReview;
  estimate?: CustomRingEstimate;
  quotes?: SentQuote[];
  /** Days a quote is valid when none are typed. Only for one request, not in a list. */
  defaultValidDays?: number;
  /** Only while the customer waits for a new price. */
  renewal?: QuoteRenewal;
}

export interface QuotePreview {
  lines?: PriceEstimateLine[];
  /** Absent when a part has no price. */
  totalVnd?: string;
  issues?: CatalogIssue[];
  validUntil: string;
  pricedAt: string;
}

export interface QuoteCreateRequest {
  actor: VerifiedActor;
  designId: string;
  customerNote?: string;
}

export interface QuoteRequestActionRequest {
  actor: VerifiedActor;
  requestId: string;
}

export interface QuoteWaveRequest {
  actor: VerifiedActor;
  requestId: string;
  zoneCode: string;
}

export interface QuoteAnswerRequest {
  actor: VerifiedActor;
  quoteId: string;
  /** Only for RejectQuote. */
  reason?: string;
}

export interface QuoteStaffListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  stage?: QuoteStage;
}

export interface QuoteAssessRequest {
  actor: VerifiedActor;
  requestId: string;
  result: AssessResult;
  technicalSpec?: TechnicalSpec;
  approvedVariantId?: string;
  reviewNote?: string;
}

export interface QuoteDraftRequest {
  actor: VerifiedActor;
  requestId: string;
  laborVnd: string;
  expectedCompletionDate: string;
  managerNote?: string;
  workshopQuote?: WorkshopQuote;
  validDays?: number;
}

export interface QuoteReturnRequest {
  actor: VerifiedActor;
  requestId: string;
  reason: string;
}

export interface QuoteServiceClient {
  requestQuote(
    request: QuoteCreateRequest,
    metadata?: Metadata,
  ): Observable<QuoteVersion>;
  listQuoteVersions(
    request: DesignRequest,
    metadata?: Metadata,
  ): Observable<QuoteVersionListResponse>;
  cancelQuoteRequest(
    request: QuoteRequestActionRequest,
    metadata?: Metadata,
  ): Observable<QuoteVersion>;
  restoreQuoteVersion(
    request: QuoteRequestActionRequest,
    metadata?: Metadata,
  ): Observable<QuoteVersion>;
  acceptQuote(
    request: QuoteAnswerRequest,
    metadata?: Metadata,
  ): Observable<QuoteVersion>;
  rejectQuote(
    request: QuoteAnswerRequest,
    metadata?: Metadata,
  ): Observable<QuoteVersion>;
  renewQuote(
    request: QuoteAnswerRequest,
    metadata?: Metadata,
  ): Observable<QuoteVersion>;
  listQuoteReviews(
    request: QuoteStaffListRequest,
    metadata?: Metadata,
  ): Observable<PaginatedGrpcResult<QuoteReview>>;
  getQuoteReview(
    request: QuoteRequestActionRequest,
    metadata?: Metadata,
  ): Observable<QuoteReview>;
  assessQuoteRequest(
    request: QuoteAssessRequest,
    metadata?: Metadata,
  ): Observable<QuoteReview>;
  drawQuoteWave(
    request: QuoteWaveRequest,
    metadata?: Metadata,
  ): Observable<EngravingWave>;
  listQuotePricings(
    request: QuoteStaffListRequest,
    metadata?: Metadata,
  ): Observable<PaginatedGrpcResult<QuotePricing>>;
  getQuotePricing(
    request: QuoteRequestActionRequest,
    metadata?: Metadata,
  ): Observable<QuotePricing>;
  previewQuote(
    request: QuoteDraftRequest,
    metadata?: Metadata,
  ): Observable<QuotePreview>;
  sendQuote(
    request: QuoteDraftRequest,
    metadata?: Metadata,
  ): Observable<QuotePricing>;
  returnQuoteRequest(
    request: QuoteReturnRequest,
    metadata?: Metadata,
  ): Observable<QuotePricing>;
}

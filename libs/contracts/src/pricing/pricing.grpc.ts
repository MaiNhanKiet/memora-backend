// gRPC contracts of the V3 prices, mirrors proto/pricing/v1/pricing.proto.
// int64 is a string on the wire (`longs: String`).

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';

export const PRICING_PACKAGE = 'memora.pricing.v1';
export const PRICE_SERVICE_NAME = 'PriceService';

export const PRICE_TYPES = [
  'MATERIAL_PER_GRAM',
  'TEMPLATE_LABOR_FEE',
  'VARIANT_LABOR_FEE',
  'GEMSTONE_UNIT',
  'ENGRAVING_FEE',
] as const;
export type PriceType = (typeof PRICE_TYPES)[number];

export const PRICE_TARGET_TYPES = [
  'MATERIAL',
  'TEMPLATE',
  'VARIANT',
  'GEMSTONE',
  'ENGRAVING',
] as const;
export type PriceTargetType = (typeof PRICE_TARGET_TYPES)[number];

export const PRICED_ENGRAVING_TYPES = [
  'TEXT',
  'SOUNDWAVE',
  'FINGERPRINT',
] as const;
export type PricedEngravingType = (typeof PRICED_ENGRAVING_TYPES)[number];

export const PRICE_VERSION_STATES = ['PAST', 'CURRENT', 'SCHEDULED'] as const;
export type PriceVersionState = (typeof PRICE_VERSION_STATES)[number];

export const PRICE_LINE_KINDS = [
  'MATERIAL',
  'LABOR',
  'GEMSTONE',
  'ENGRAVING',
] as const;
export type PriceLineKind = (typeof PRICE_LINE_KINDS)[number];

export const MAX_PRICE_VND = 100_000_000_000;

export const PRICE_REASONS = {
  /** 400: not exactly the reference the price type needs. */
  TARGET_INVALID: 'PRICE_TARGET_INVALID',
  /** 404 */
  TARGET_NOT_FOUND: 'PRICE_TARGET_NOT_FOUND',
  /** 409: the target already has its item. */
  ITEM_EXISTS: 'PRICE_ITEM_EXISTS',
  /** 404 */
  ITEM_NOT_FOUND: 'PRICE_ITEM_NOT_FOUND',
  /** 400: not a whole number from 0 to MAX_PRICE_VND, or a start without an amount. */
  AMOUNT_INVALID: 'PRICE_AMOUNT_INVALID',
  /** 400 */
  DATE_IN_PAST: 'PRICE_DATE_IN_PAST',
  /** 409: another change of the same item was saved first. */
  CHANGED_CONCURRENTLY: 'PRICE_CHANGED_CONCURRENTLY',
  /** 412 with details: the ring cannot be made as chosen. */
  CONFIGURATION_INVALID: 'CONFIGURATION_INVALID',
  /** 412 with details: a part has no price in effect. */
  NOT_CONFIGURED: 'PRICE_NOT_CONFIGURED',
} as const;

export interface PriceTarget {
  type: PriceTargetType;
  /** Absent for ENGRAVING: `code` is the engraving type. */
  id?: string;
  code: string;
  name: string;
}

export interface PricePeriod {
  priceVersionId: string;
  amountVnd: string;
  effectiveFrom: string;
  /** Absent: no end. */
  effectiveTo?: string;
}

export interface PriceItem {
  priceItemId: string;
  priceType: PriceType;
  target: PriceTarget;
  isActive: boolean;
  /** Absent: no price in effect now. */
  currentPrice?: PricePeriod;
  nextPrice?: PricePeriod;
}

export interface PriceItemListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  priceType?: PriceType;
  ringTemplateId?: string;
  search?: string;
}

export interface PriceItemCreateRequest {
  actor: VerifiedActor;
  priceType: PriceType;
  materialId?: string;
  ringTemplateId?: string;
  ringVariantId?: string;
  gemstoneId?: string;
  engravingType?: PricedEngravingType;
  amountVnd?: string;
  effectiveFrom?: string;
}

export interface PriceVersion extends PricePeriod {
  priceItemId: string;
  state: PriceVersionState;
  createdBy: { userId: string; fullName: string };
  createdAt: string;
}

export interface PriceVersionListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  priceItemId: string;
}

export interface PriceVersionCreateRequest {
  actor: VerifiedActor;
  priceItemId: string;
  amountVnd: string;
  effectiveFrom?: string;
}

export interface PriceEstimateRequest {
  ringVariantId: string;
  stones?: { positionCode: string; gemstoneId: string; quantity: number }[];
  engravings?: { zoneCode: string; engravingType: string }[];
}

export interface PriceEstimateLine {
  kind: PriceLineKind;
  label: string;
  /** Absent: an amount that is not in the price list. */
  priceVersionId?: string;
  quantity: number;
  unit?: 'GRAM';
  unitPriceVnd: string;
  subtotalVnd: string;
  gemstoneId?: string;
  engravingType?: string;
  positionCodes?: string[];
}

export interface PriceEstimate {
  ringVariantId: string;
  pricedAt: string;
  lines: PriceEstimateLine[];
  totalVnd: string;
}

export interface PriceServiceClient {
  estimatePrice(
    request: PriceEstimateRequest,
    metadata?: Metadata,
  ): Observable<PriceEstimate>;
  listPriceItems(
    request: PriceItemListRequest,
    metadata?: Metadata,
  ): Observable<PaginatedGrpcResult<PriceItem>>;
  createPriceItem(
    request: PriceItemCreateRequest,
    metadata?: Metadata,
  ): Observable<PriceItem>;
  listPriceVersions(
    request: PriceVersionListRequest,
    metadata?: Metadata,
  ): Observable<PaginatedGrpcResult<PriceVersion>>;
  createPriceVersion(
    request: PriceVersionCreateRequest,
    metadata?: Metadata,
  ): Observable<PriceVersion>;
}

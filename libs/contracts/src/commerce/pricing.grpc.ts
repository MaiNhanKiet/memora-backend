// Contract gRPC của Commerce Pricing, khớp proto/commerce/v1/pricing.proto.

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { GemstoneSelectionItem } from './cart.grpc';

export const POLISHING_3Y_PLAN_CODE = 'POLISHING_3Y';

export interface EstimatePriceRequest {
  templateVariantId: string;
  targetSize: number;
  gemstoneOptionIds: string[];
  personalizationPackage: string;
  maintenancePlan?: string;
  gemstoneConfiguration?: { items: GemstoneSelectionItem[] };
}

export interface PriceBreakdown {
  baseBlankPrice: number;
  gemstonesPrice: number;
  personalizationFee: number;
  resizeFee: number;
  maintenancePlanFee?: number;
}

export interface GemstonePriceLineItem {
  gemstoneOptionId: string;
  price: number;
  slotNumber?: number;
  certifiedGemstoneId?: string;
  priceVersionId?: string;
}

export interface EstimatePriceResponse {
  estimatedTotal: number;
  currency: string;
  estimatedAt: string;
  breakdown: PriceBreakdown;
  gemstoneLineItems: GemstonePriceLineItem[];
  priceSources?: {
    blankPriceVersionId: string;
    personalizationPriceVersionId?: string;
    resizeRuleId?: string;
    maintenancePlanPriceVersionId?: string;
  };
}

// Admin Price Items
export interface ListPriceItemsRequest {
  /** RING_BLANK item of this variant. */
  templateVariantId?: string;
  /** RING_BLANK items of every variant of this template. */
  ringTemplateId?: string;
  priceType?: string;
  status?: string;
  limit?: number;
  offset?: number;
}

export interface PriceItemResponse {
  id: string;
  priceType: string;
  templateVariantId?: string;
  gemstoneOptionId?: string;
  certifiedGemstoneId?: string;
  personalizationPackage?: string;
  code: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  activePriceVersion?: PriceVersionResponse;
  /** DRAFT versions waiting for review, newest first. */
  pendingPriceVersions?: PriceVersionResponse[];
  /** Newest version in any status: the latest version a new draft is based on. */
  latestPriceVersionId?: string;
}

export interface ListPriceItemsResponse {
  items: PriceItemResponse[];
  total: number;
}

export interface CreatePriceItemRequest {
  priceType: string;
  code: string;
  templateVariantId?: string;
  gemstoneOptionId?: string;
  certifiedGemstoneId?: string;
  personalizationPackage?: string;
  status?: string;
}

// Admin Price Versions
export interface ListPriceVersionsRequest {
  priceItemId?: string;
  status?: string;
  limit?: number;
  offset?: number;
}

export interface PriceVersionResponse {
  id: string;
  priceItemId: string;
  amount: number;
  currency: string;
  versionNo: number;
  status: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  sourceType: string;
  marketSnapshotJson?: string;
  reviewNote?: string;
  createdByUserId?: string;
  reviewedByUserId?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface ListPriceVersionsResponse {
  versions: PriceVersionResponse[];
  total: number;
}

export interface CreatePriceVersionRequest {
  priceItemId: string;
  amount: number;
  currency?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  sourceType?: string;
  marketSnapshotJson?: string;
  createdByUserId?: string;
}

export interface ApprovePriceVersionRequest {
  versionId: string;
  reviewNote?: string;
  reviewedByUserId?: string;
  expectedActiveVersionId?: string;
}

export interface RejectPriceVersionRequest {
  versionId: string;
  reviewNote: string;
  reviewedByUserId?: string;
}

// Admin Pricing Rules
export interface ListPricingRulesRequest {
  ruleType?: string;
  status?: string;
  limit?: number;
  offset?: number;
}

export interface PricingRuleResponse {
  id: string;
  ruleType: string;
  code: string;
  name: string;
  templateVariantId?: string;
  resizeDirection?: string;
  deliveryZoneCode?: string;
  cancellationStage?: string;
  redeliveryReason?: string;
  configJson?: string;
  versionNo: number;
  status: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  createdByUserId?: string;
  approvedByUserId?: string;
  approvedAt?: string;
  createdAt: string;
  /** PR-11: names of the template variant (RESIZE_FEE rules only). */
  templateCode?: string;
  templateName?: string;
  materialName?: string;
  standardSize?: number;
}

export interface ListPricingRulesResponse {
  rules: PricingRuleResponse[];
  total: number;
}

export interface CreatePricingRuleRequest {
  ruleType: string;
  code: string;
  name: string;
  templateVariantId?: string;
  resizeDirection?: string;
  deliveryZoneCode?: string;
  cancellationStage?: string;
  redeliveryReason?: string;
  configJson?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  createdByUserId?: string;
}

export interface ActivatePricingRuleRequest {
  ruleId: string;
  approvedByUserId?: string;
  expectedActiveRuleId?: string;
}

/** PR-05: approved scopes of the fee rules (Kiệt, 2026-12-11). */
export const DELIVERY_ZONE_CODES = ['STORE_AREA'] as const;
export const CANCELLATION_STAGES = [
  'BEFORE_PRODUCTION_LOCK',
  'IN_PRODUCTION',
  'READY_FOR_HANDOVER',
] as const;
export type CancellationStage = (typeof CANCELLATION_STAGES)[number];
export const REDELIVERY_REASONS = [
  'CUSTOMER_AT_FAULT',
  'NO_CUSTOMER_FAULT',
  'MEMORA_FAULT',
] as const;
export type RedeliveryReason = (typeof REDELIVERY_REASONS)[number];
/** Stable prefix of the 409 when a money flow finds no ACTIVE rule: `PRICING_RULE_MISSING:<ruleType>:<scope>`. */
export const PRICING_RULE_MISSING = 'PRICING_RULE_MISSING';

/** PR-07: delete a DRAFT rule. */
export interface DeletePricingRuleRequest {
  ruleId: string;
  deletedByUserId?: string;
}

export interface DeletePricingRuleResponse {
  ruleId: string;
}

/** PR-08: stop the ACTIVE rule without a replacement. */
export interface ArchivePricingRuleRequest {
  ruleId: string;
  archivedByUserId?: string;
  /** Must equal ruleId (the rule the reviewer saw active). Mismatch: 409 ACTIVE_RULE_CHANGED. */
  expectedActiveRuleId: string;
}

/**
 * Internal: the fee of the ACTIVE rule of one scope (DELIVERY_FEE zone, CANCELLATION_FEE stage,
 * REDELIVERY_FEE reason). No rule: FAILED_PRECONDITION `PRICING_RULE_MISSING:<ruleType>:<scope>`.
 */
export interface GetActiveFeeRequest {
  ruleType: string;
  scope: string;
}

export interface GetActiveFeeResponse {
  pricingRuleId: string;
  code: string;
  versionNo: number;
  /** VND, from config base_fee. */
  amount: number;
}

export interface PricingServiceClient {
  estimatePrice(
    request: EstimatePriceRequest,
    metadata?: Metadata,
  ): Observable<EstimatePriceResponse>;

  listPriceItems(
    request: ListPriceItemsRequest,
    metadata?: Metadata,
  ): Observable<ListPriceItemsResponse>;

  createPriceItem(
    request: CreatePriceItemRequest,
    metadata?: Metadata,
  ): Observable<PriceItemResponse>;

  listPriceVersions(
    request: ListPriceVersionsRequest,
    metadata?: Metadata,
  ): Observable<ListPriceVersionsResponse>;

  createPriceVersion(
    request: CreatePriceVersionRequest,
    metadata?: Metadata,
  ): Observable<PriceVersionResponse>;

  approvePriceVersion(
    request: ApprovePriceVersionRequest,
    metadata?: Metadata,
  ): Observable<PriceVersionResponse>;

  rejectPriceVersion(
    request: RejectPriceVersionRequest,
    metadata?: Metadata,
  ): Observable<PriceVersionResponse>;

  listPricingRules(
    request: ListPricingRulesRequest,
    metadata?: Metadata,
  ): Observable<ListPricingRulesResponse>;

  createPricingRule(
    request: CreatePricingRuleRequest,
    metadata?: Metadata,
  ): Observable<PricingRuleResponse>;

  activatePricingRule(
    request: ActivatePricingRuleRequest,
    metadata?: Metadata,
  ): Observable<PricingRuleResponse>;

  deletePricingRule(
    request: DeletePricingRuleRequest,
    metadata?: Metadata,
  ): Observable<DeletePricingRuleResponse>;

  archivePricingRule(
    request: ArchivePricingRuleRequest,
    metadata?: Metadata,
  ): Observable<PricingRuleResponse>;

  getActiveFee(
    request: GetActiveFeeRequest,
    metadata?: Metadata,
  ): Observable<GetActiveFeeResponse>;
}

export interface PricingServiceHandler {
  estimatePrice(request: EstimatePriceRequest): Promise<EstimatePriceResponse>;
  listPriceItems(
    request: ListPriceItemsRequest,
  ): Promise<ListPriceItemsResponse>;
  createPriceItem(request: CreatePriceItemRequest): Promise<PriceItemResponse>;
  listPriceVersions(
    request: ListPriceVersionsRequest,
  ): Promise<ListPriceVersionsResponse>;
  createPriceVersion(
    request: CreatePriceVersionRequest,
  ): Promise<PriceVersionResponse>;
  approvePriceVersion(
    request: ApprovePriceVersionRequest,
  ): Promise<PriceVersionResponse>;
  rejectPriceVersion(
    request: RejectPriceVersionRequest,
  ): Promise<PriceVersionResponse>;
  listPricingRules(
    request: ListPricingRulesRequest,
  ): Promise<ListPricingRulesResponse>;
  createPricingRule(
    request: CreatePricingRuleRequest,
  ): Promise<PricingRuleResponse>;
  activatePricingRule(
    request: ActivatePricingRuleRequest,
  ): Promise<PricingRuleResponse>;
  deletePricingRule(
    request: DeletePricingRuleRequest,
  ): Promise<DeletePricingRuleResponse>;
  archivePricingRule(
    request: ArchivePricingRuleRequest,
  ): Promise<PricingRuleResponse>;
  getActiveFee(request: GetActiveFeeRequest): Promise<GetActiveFeeResponse>;
}

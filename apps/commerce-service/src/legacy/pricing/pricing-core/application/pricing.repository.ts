export const PRICING_REPOSITORY = Symbol('PRICING_REPOSITORY');

/** Active amounts (VND) keyed by variant id, gemstone option id and personalization package. */
export interface ActiveAmounts {
  readonly blankByVariantId: ReadonlyMap<string, number>;
  readonly gemstoneByOptionId: ReadonlyMap<string, number>;
  readonly personalizationByPackage: ReadonlyMap<string, number>;
}

export interface ActiveAmountsQuery {
  readonly variantIds: string[];
  readonly gemstoneOptionIds: string[];
  readonly personalizationPackages: string[];
}

export interface PricingVariantRecord {
  readonly id: string;
  readonly status: string;
  readonly standardSize: number;
  readonly maxUpDelta?: number;
  readonly maxDownDelta?: number;
}

export interface PriceVersionRecord {
  readonly id: string;
  readonly priceItemId: string;
  readonly amount: number;
  readonly currency: string;
  readonly versionNo: number;
  readonly status: string;
  readonly effectiveFrom?: Date;
  readonly effectiveTo?: Date;
  readonly sourceType: string;
  readonly marketSnapshotJson?: unknown;
  readonly reviewNote?: string;
  readonly createdByUserId?: string;
  readonly reviewedByUserId?: string;
  readonly reviewedAt?: Date;
  readonly createdAt: Date;
  readonly gemstoneOptionId?: string;
}

export interface PriceItemRecord {
  readonly id: string;
  readonly priceType: string;
  readonly templateVariantId?: string;
  readonly gemstoneOptionId?: string;
  readonly certifiedGemstoneId?: string;
  readonly personalizationPackage?: string;
  readonly code: string;
  readonly status: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  /** The ACTIVE version, if any. */
  readonly activePriceVersion?: PriceVersionRecord;
  /** DRAFT versions waiting for review, newest first. */
  readonly pendingPriceVersions: readonly PriceVersionRecord[];
  /** Newest version in any status (highest version_no): expectedLatestVersionId for a new draft. */
  readonly latestPriceVersionId?: string;
}

export interface PricingRuleRecord {
  readonly id: string;
  readonly ruleType: string;
  readonly code: string;
  readonly name: string;
  readonly templateVariantId?: string;
  readonly resizeDirection?: string;
  readonly deliveryZoneCode?: string;
  readonly cancellationStage?: string;
  readonly redeliveryReason?: string;
  readonly configJson?: unknown;
  readonly versionNo: number;
  readonly status: string;
  readonly effectiveFrom?: Date;
  readonly effectiveTo?: Date;
  readonly createdByUserId?: string;
  readonly approvedByUserId?: string;
  readonly approvedAt?: Date;
  readonly createdAt: Date;
  /** PR-11: names of the template variant (RESIZE_FEE rules, list read only). */
  readonly variant?: {
    readonly templateCode: string;
    readonly templateName: string;
    readonly materialName: string;
    readonly standardSize: number;
  };
}

/** Rule types read by money flows through one scope column (not RESIZE_FEE). */
export const SCOPED_FEE_RULE_TYPES = [
  'DELIVERY_FEE',
  'CANCELLATION_FEE',
  'REDELIVERY_FEE',
] as const;
export type ScopedFeeRuleType = (typeof SCOPED_FEE_RULE_TYPES)[number];

export interface CreatePriceItemInput {
  readonly priceType: string;
  readonly code: string;
  readonly templateVariantId?: string;
  readonly gemstoneOptionId?: string;
  readonly certifiedGemstoneId?: string;
  readonly personalizationPackage?: string;
  readonly status: string;
}

export interface CreatePriceVersionInput {
  readonly priceItemId: string;
  readonly amount: number;
  readonly currency: string;
  readonly versionNo: number;
  readonly status: string;
  readonly effectiveFrom?: Date;
  readonly effectiveTo?: Date;
  readonly sourceType: string;
  readonly marketSnapshotJson?: Record<string, unknown>;
  readonly createdByUserId?: string;
}

export interface CreatePricingRuleInput {
  readonly ruleType: string;
  readonly code: string;
  readonly name: string;
  readonly templateVariantId?: string;
  readonly resizeDirection?: string;
  readonly deliveryZoneCode?: string;
  readonly cancellationStage?: string;
  readonly redeliveryReason?: string;
  readonly configJson: Record<string, unknown>;
  readonly versionNo: number;
  readonly status: string;
  readonly effectiveFrom?: Date;
  readonly effectiveTo?: Date;
  readonly createdByUserId?: string;
}

export interface PricingEstimateReader {
  validateGemstoneSelections(
    variantId: string,
    selections: readonly GemstoneSelectionItem[],
    at: Date,
  ): Promise<ValidatedGemstoneSelection[]>;
  findVariantById(id: string): Promise<PricingVariantRecord | undefined>;
  findActivePriceVersionByVariantId(
    variantId: string,
    at: Date,
  ): Promise<PriceVersionRecord | undefined>;
  findActivePriceVersionsByGemstoneOptionIds(
    gemstoneOptionIds: readonly string[],
    at: Date,
  ): Promise<PriceVersionRecord[]>;
  findActivePriceVersionByPersonalizationPackage(
    pkg: string,
    at: Date,
  ): Promise<PriceVersionRecord | undefined>;
  findActivePriceVersionByMaintenancePlan(
    planCode: string,
    at: Date,
  ): Promise<PriceVersionRecord | undefined>;
  findActiveResizeRule(
    variantId: string,
    direction: 'UP' | 'DOWN',
    at: Date,
  ): Promise<PricingRuleRecord | undefined>;
}

export interface PricingRepository extends PricingEstimateReader {
  /**
   * Port for the catalog domain (consultation price-from): the ACTIVE amounts of many price
   * items in one query. Items without an ACTIVE price version are absent from the maps.
   */
  findActiveAmounts(input: ActiveAmountsQuery): Promise<ActiveAmounts>;

  /** templateVariantId / ringTemplateId narrow to RING_BLANK items of that variant or template. */
  findPriceItems(filter: {
    templateVariantId?: string;
    ringTemplateId?: string;
    priceType?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{ items: PriceItemRecord[]; total: number }>;
  findPriceItemById(id: string): Promise<PriceItemRecord | undefined>;
  findPriceItemByCode(code: string): Promise<PriceItemRecord | undefined>;
  createPriceItem(data: CreatePriceItemInput): Promise<PriceItemRecord>;

  findPriceVersions(filter: {
    priceItemId?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{ versions: PriceVersionRecord[]; total: number }>;
  getLatestVersionNoForPriceItem(priceItemId: string): Promise<number>;
  createPriceVersion(
    data: CreatePriceVersionInput,
  ): Promise<PriceVersionRecord>;
  /** expectedActiveVersionId: a version id or 'NONE'; a mismatch throws 409 ACTIVE_PRICE_CHANGED:<id|NONE>. */
  approvePriceVersion(
    versionId: string,
    actorId?: string,
    reviewNote?: string,
    expectedActiveVersionId?: string,
  ): Promise<PriceVersionRecord>;
  rejectPriceVersion(
    versionId: string,
    actorId?: string,
    reviewNote?: string,
  ): Promise<PriceVersionRecord>;

  findPricingRules(filter: {
    ruleType?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{ rules: PricingRuleRecord[]; total: number }>;
  getLatestVersionNoForPricingRule(
    ruleType: string,
    code: string,
  ): Promise<number>;
  createPricingRule(data: CreatePricingRuleInput): Promise<PricingRuleRecord>;
  /** expectedActiveRuleId: a rule id or 'NONE'; a mismatch throws 409 ACTIVE_RULE_CHANGED:<id|NONE>. */
  /** PR-07: delete a DRAFT rule. Errors: PRICING_RULE_NOT_FOUND, PRICING_RULE_NOT_DRAFT. */
  deleteDraftPricingRule(ruleId: string): Promise<void>;
  /** PR-08: ACTIVE -> ARCHIVED with no replacement. 409 ACTIVE_RULE_CHANGED on mismatch. */
  archivePricingRule(
    ruleId: string,
    actorId: string | undefined,
    expectedActiveRuleId: string,
  ): Promise<PricingRuleRecord>;
  /** The ACTIVE rule of one scope, if any. */
  findActiveScopedRule(
    ruleType: ScopedFeeRuleType,
    scope: string,
  ): Promise<PricingRuleRecord | undefined>;
  activatePricingRule(
    ruleId: string,
    actorId?: string,
    expectedActiveRuleId?: string,
  ): Promise<PricingRuleRecord>;
}
import type { GemstoneSelectionItem } from '@app/contracts';
import type { ValidatedGemstoneSelection } from '../../../shared/gemstone-configuration/domain/validated-gemstone-selection';

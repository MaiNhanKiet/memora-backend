import { ConflictException, Injectable } from '@nestjs/common';
import type {
  EstimatePriceRequest,
  GemstoneSelectionItem,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import type {
  price_items,
  price_versions,
  pricing_rules,
  template_variants,
} from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { activeAt } from '../../../shared/pricing/infrastructure/active-prices';
import { resolveGemstoneSelections } from '../../../shared/gemstone-configuration/infrastructure/resolve-gemstone-selections';
import { EstimatePriceUseCase } from '../application/estimate-price.use-case';
import type {
  CreatePriceItemInput,
  CreatePriceVersionInput,
  CreatePricingRuleInput,
  PriceItemRecord,
  PriceVersionRecord,
  PricingEstimateReader,
  PricingRepository,
  PricingRuleRecord,
  PricingVariantRecord,
  ActiveAmounts,
  ActiveAmountsQuery,
  ScopedFeeRuleType,
} from '../application/pricing.repository';

function toVariantRecord(v: template_variants): PricingVariantRecord {
  return {
    id: v.id,
    status: v.status,
    standardSize: Number(v.standard_size),
    maxUpDelta: v.max_up_delta ? Number(v.max_up_delta) : undefined,
    maxDownDelta: v.max_down_delta ? Number(v.max_down_delta) : undefined,
  };
}

function toPriceVersionRecord(
  pv: price_versions & { price_items?: { gemstone_option_id: string | null } },
): PriceVersionRecord {
  return {
    id: pv.id,
    priceItemId: pv.price_item_id,
    amount: Number(pv.amount),
    currency: pv.currency,
    versionNo: pv.version_no,
    status: pv.status,
    effectiveFrom: pv.effective_from ?? undefined,
    effectiveTo: pv.effective_to ?? undefined,
    sourceType: pv.source_type,
    marketSnapshotJson: pv.market_snapshot_json ?? undefined,
    reviewNote: pv.review_note ?? undefined,
    createdByUserId: pv.created_by_user_id ?? undefined,
    reviewedByUserId: pv.reviewed_by_user_id ?? undefined,
    reviewedAt: pv.reviewed_at ?? undefined,
    createdAt: pv.created_at,
    gemstoneOptionId: pv.price_items?.gemstone_option_id ?? undefined,
  };
}

/**
 * price_items -> price_versions is introspected as one-to-one (partial unique on ACTIVE), but an
 * item keeps every DRAFT / REJECTED / SUPERSEDED version too: versions are passed in explicitly,
 * newest first, so the ACTIVE one is never confused with another version.
 */
function toPriceItemRecord(
  item: price_items,
  versions: readonly price_versions[] = [],
): PriceItemRecord {
  return {
    id: item.id,
    priceType: item.price_type,
    templateVariantId: item.template_variant_id ?? undefined,
    gemstoneOptionId: item.gemstone_option_id ?? undefined,
    certifiedGemstoneId: item.certified_gemstone_id ?? undefined,
    personalizationPackage: item.personalization_package ?? undefined,
    code: item.code,
    status: item.status,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    activePriceVersion: (() => {
      const active = versions.find((v) => v.status === 'ACTIVE');
      return active ? toPriceVersionRecord(active) : undefined;
    })(),
    pendingPriceVersions: versions
      .filter((v) => v.status === 'DRAFT')
      .map((v) => toPriceVersionRecord(v)),
    latestPriceVersionId: versions[0]?.id,
  };
}

/** The scope one ACTIVE rule occupies; undefined when the rule type has no scope key. */
function ruleScope(
  target: pricing_rules,
): Prisma.pricing_rulesWhereInput | undefined {
  if (target.rule_type === 'DELIVERY_FEE' && target.delivery_zone_code)
    return {
      rule_type: 'DELIVERY_FEE',
      delivery_zone_code: target.delivery_zone_code,
    };
  if (target.rule_type === 'CANCELLATION_FEE' && target.cancellation_stage)
    return {
      rule_type: 'CANCELLATION_FEE',
      cancellation_stage: target.cancellation_stage,
    };
  if (target.rule_type === 'REDELIVERY_FEE' && target.redelivery_reason)
    return {
      rule_type: 'REDELIVERY_FEE',
      redelivery_reason: target.redelivery_reason,
    };
  if (
    target.rule_type === 'RESIZE_FEE' &&
    target.template_variant_id &&
    target.resize_direction
  )
    return {
      rule_type: 'RESIZE_FEE',
      template_variant_id: target.template_variant_id,
      resize_direction: target.resize_direction,
    };
  return undefined;
}

function toPricingRuleRecord(rule: pricing_rules): PricingRuleRecord {
  return {
    id: rule.id,
    ruleType: rule.rule_type,
    code: rule.code,
    name: rule.name,
    templateVariantId: rule.template_variant_id ?? undefined,
    resizeDirection: rule.resize_direction ?? undefined,
    deliveryZoneCode: rule.delivery_zone_code ?? undefined,
    cancellationStage: rule.cancellation_stage ?? undefined,
    redeliveryReason: rule.redelivery_reason ?? undefined,
    configJson: rule.config_json ?? undefined,
    versionNo: rule.version_no,
    status: rule.status,
    effectiveFrom: rule.effective_from ?? undefined,
    effectiveTo: rule.effective_to ?? undefined,
    createdByUserId: rule.created_by_user_id ?? undefined,
    approvedByUserId: rule.approved_by_user_id ?? undefined,
    approvedAt: rule.approved_at ?? undefined,
    createdAt: rule.created_at,
  };
}

export function findActiveMaintenancePlanPriceVersion(
  db: Prisma.TransactionClient,
  planCode: string,
  at: Date,
) {
  return db.price_versions.findFirst({
    where: {
      ...activeAt(at),
      currency: 'VND',
      price_items: {
        code: `PLAN_${planCode}`,
        price_type: 'MAINTENANCE_PLAN',
        status: 'ACTIVE',
      },
    },
    include: { price_items: true },
  });
}

class PrismaPricingEstimateReader implements PricingEstimateReader {
  constructor(
    private readonly db: Prisma.TransactionClient,
    // Final Quote prices an order that already exists, so its template may
    // have been paused or archived since. New estimates keep requiring an ACTIVE one.
    private readonly allowInactiveTemplate = false,
  ) {}

  validateGemstoneSelections(
    variantId: string,
    selections: readonly GemstoneSelectionItem[],
    at: Date,
  ) {
    return resolveGemstoneSelections(this.db, variantId, selections, at);
  }

  async findVariantById(id: string): Promise<PricingVariantRecord | undefined> {
    const row = await this.db.template_variants.findFirst({
      where: {
        id,
        ...(this.allowInactiveTemplate
          ? {}
          : { ring_templates: { status: 'ACTIVE' } }),
        materials: { status: 'ACTIVE' },
      },
    });
    return row ? toVariantRecord(row) : undefined;
  }

  async findActivePriceVersionByVariantId(
    variantId: string,
    at: Date,
  ): Promise<PriceVersionRecord | undefined> {
    const row = await this.db.price_versions.findFirst({
      where: {
        ...activeAt(at),
        currency: 'VND',
        price_items: {
          template_variant_id: variantId,
          price_type: 'RING_BLANK',
          status: 'ACTIVE',
        },
      },
      include: { price_items: true },
    });
    return row ? toPriceVersionRecord(row) : undefined;
  }

  async findActivePriceVersionsByGemstoneOptionIds(
    gemstoneOptionIds: readonly string[],
    at: Date,
  ): Promise<PriceVersionRecord[]> {
    if (gemstoneOptionIds.length === 0) {
      return [];
    }
    const rows = await this.db.price_versions.findMany({
      where: {
        ...activeAt(at),
        currency: 'VND',
        price_items: {
          gemstone_option_id: { in: [...gemstoneOptionIds] },
          price_type: 'GEMSTONE',
          status: 'ACTIVE',
        },
      },
      include: { price_items: true },
    });
    return rows.map((r) => toPriceVersionRecord(r));
  }

  async findActivePriceVersionByPersonalizationPackage(
    pkg: string,
    at: Date,
  ): Promise<PriceVersionRecord | undefined> {
    const row = await this.db.price_versions.findFirst({
      where: {
        ...activeAt(at),
        currency: 'VND',
        price_items: {
          personalization_package: pkg,
          price_type: 'PERSONALIZATION',
          status: 'ACTIVE',
        },
      },
      include: { price_items: true },
    });
    return row ? toPriceVersionRecord(row) : undefined;
  }

  async findActivePriceVersionByMaintenancePlan(
    planCode: string,
    at: Date,
  ): Promise<PriceVersionRecord | undefined> {
    const row = await findActiveMaintenancePlanPriceVersion(
      this.db,
      planCode,
      at,
    );
    return row ? toPriceVersionRecord(row) : undefined;
  }

  async findActiveResizeRule(
    variantId: string,
    direction: 'UP' | 'DOWN',
    at: Date,
  ): Promise<PricingRuleRecord | undefined> {
    const row = await this.db.pricing_rules.findFirst({
      where: {
        rule_type: 'RESIZE_FEE',
        template_variant_id: variantId,
        resize_direction: direction,
        ...activeAt(at),
      },
    });
    return row ? toPricingRuleRecord(row) : undefined;
  }
}

/**
 * existingOrder (Final Quote): the template may be PAUSED or ARCHIVED and the variant INACTIVE,
 * and the resize range is not re-checked (Q3/Q6). Without it every check applies.
 */
export function estimatePriceInTransaction(
  tx: Prisma.TransactionClient,
  request: EstimatePriceRequest,
  at: Date,
  options: { existingOrder?: boolean } = {},
) {
  const existingOrder = options.existingOrder === true;
  const estimatePrice = new EstimatePriceUseCase(
    new PrismaPricingEstimateReader(tx, existingOrder),
  );
  return estimatePrice.snapshot(request, at, { existingOrder });
}

@Injectable()
export class PrismaPricingRepository
  extends PrismaPricingEstimateReader
  implements PricingRepository
{
  constructor(private readonly prisma: LegacyPrismaService) {
    super(prisma);
  }

  async findPriceItems(filter: {
    templateVariantId?: string;
    ringTemplateId?: string;
    priceType?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{ items: PriceItemRecord[]; total: number }> {
    const where: Prisma.price_itemsWhereInput = {
      ...(filter.priceType ? { price_type: filter.priceType } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.templateVariantId
        ? {
            price_type: 'RING_BLANK',
            template_variant_id: filter.templateVariantId,
          }
        : {}),
      ...(filter.ringTemplateId
        ? {
            price_type: 'RING_BLANK',
            template_variants: { ring_template_id: filter.ringTemplateId },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.price_items.findMany({
        where,
        take: filter.limit,
        skip: filter.offset,
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.price_items.count({ where }),
    ]);
    const versions = await this.versionsByItem(items.map(({ id }) => id));
    return {
      items: items.map((i) => toPriceItemRecord(i, versions.get(i.id))),
      total,
    };
  }

  async findPriceItemById(id: string): Promise<PriceItemRecord | undefined> {
    const row = await this.prisma.price_items.findUnique({ where: { id } });
    if (!row) return undefined;
    const versions = await this.versionsByItem([row.id]);
    return toPriceItemRecord(row, versions.get(row.id));
  }

  /** Every version of the items, newest first (version_no, then created_at). */
  private async versionsByItem(
    itemIds: readonly string[],
  ): Promise<Map<string, price_versions[]>> {
    const byItem = new Map<string, price_versions[]>();
    if (itemIds.length === 0) return byItem;
    const rows = await this.prisma.price_versions.findMany({
      where: { price_item_id: { in: [...itemIds] } },
      orderBy: [{ version_no: 'desc' }, { created_at: 'desc' }],
    });
    for (const row of rows) {
      byItem.set(row.price_item_id, [
        ...(byItem.get(row.price_item_id) ?? []),
        row,
      ]);
    }
    return byItem;
  }

  async findPriceItemByCode(
    code: string,
  ): Promise<PriceItemRecord | undefined> {
    const row = await this.prisma.price_items.findUnique({ where: { code } });
    return row ? toPriceItemRecord(row) : undefined;
  }

  async createPriceItem(data: CreatePriceItemInput): Promise<PriceItemRecord> {
    const row = await this.prisma.price_items.create({
      data: {
        price_type: data.priceType,
        code: data.code,
        template_variant_id: data.templateVariantId,
        gemstone_option_id: data.gemstoneOptionId,
        certified_gemstone_id: data.certifiedGemstoneId,
        personalization_package: data.personalizationPackage,
        status: data.status,
      },
    });
    return toPriceItemRecord(row);
  }

  async findPriceVersions(filter: {
    priceItemId?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{ versions: PriceVersionRecord[]; total: number }> {
    const where: Prisma.price_versionsWhereInput = {
      ...(filter.priceItemId ? { price_item_id: filter.priceItemId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
    };

    const [versions, total] = await Promise.all([
      this.prisma.price_versions.findMany({
        where,
        take: filter.limit,
        skip: filter.offset,
        orderBy: [{ created_at: 'desc' }, { version_no: 'desc' }],
      }),
      this.prisma.price_versions.count({ where }),
    ]);

    return {
      versions: versions.map((v) => toPriceVersionRecord(v)),
      total,
    };
  }

  async getLatestVersionNoForPriceItem(priceItemId: string): Promise<number> {
    const latest = await this.prisma.price_versions.findFirst({
      where: { price_item_id: priceItemId },
      orderBy: { version_no: 'desc' },
      select: { version_no: true },
    });
    return latest?.version_no ?? 0;
  }

  async createPriceVersion(
    data: CreatePriceVersionInput,
  ): Promise<PriceVersionRecord> {
    const row = await this.prisma.price_versions.create({
      data: {
        price_item_id: data.priceItemId,
        amount: data.amount,
        currency: data.currency,
        version_no: data.versionNo,
        status: data.status,
        effective_from: data.effectiveFrom,
        effective_to: data.effectiveTo,
        source_type: data.sourceType,
        market_snapshot_json: data.marketSnapshotJson as
          Prisma.InputJsonValue | undefined,
        created_by_user_id: data.createdByUserId,
      },
    });
    return toPriceVersionRecord(row);
  }

  async approvePriceVersion(
    versionId: string,
    actorId?: string,
    reviewNote?: string,
    expectedActiveVersionId?: string,
  ): Promise<PriceVersionRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      const target = await tx.price_versions.findUnique({
        where: { id: versionId },
      });
      if (!target) {
        throw new Error('PRICE_VERSION_NOT_FOUND');
      }
      if (target.status !== 'DRAFT') {
        throw new Error('PRICE_VERSION_NOT_DRAFT');
      }

      if (expectedActiveVersionId) {
        // Serialise approvals of the same price item, then compare the active version.
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`price_item:${target.price_item_id}`}, 0))`;
        const active = await tx.price_versions.findMany({
          where: { price_item_id: target.price_item_id, status: 'ACTIVE' },
          select: { id: true },
          orderBy: { id: 'asc' },
        });
        const activeIds = active.map((v) => v.id);
        const matches =
          expectedActiveVersionId === 'NONE'
            ? activeIds.length === 0
            : activeIds.length === 1 &&
              activeIds[0] === expectedActiveVersionId;
        if (!matches) {
          throw new ConflictException(
            `ACTIVE_PRICE_CHANGED:${activeIds.length > 0 ? activeIds.join(',') : 'NONE'}`,
          );
        }
      }

      await tx.price_versions.updateMany({
        where: { price_item_id: target.price_item_id, status: 'ACTIVE' },
        data: { status: 'SUPERSEDED' },
      });

      // Conditional transition: a concurrent approve or reject that committed first
      // leaves status != DRAFT, so only one decision wins and this one rolls back.
      const claimed = await tx.price_versions.updateMany({
        where: { id: versionId, status: 'DRAFT' },
        data: {
          status: 'ACTIVE',
          reviewed_by_user_id: actorId,
          reviewed_at: new Date(),
          review_note: reviewNote ?? target.review_note,
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException('PRICE_VERSION_ALREADY_REVIEWED');
      }
      return tx.price_versions.findUniqueOrThrow({ where: { id: versionId } });
    });

    return toPriceVersionRecord(row);
  }

  async rejectPriceVersion(
    versionId: string,
    actorId?: string,
    reviewNote?: string,
  ): Promise<PriceVersionRecord> {
    const target = await this.prisma.price_versions.findUnique({
      where: { id: versionId },
    });
    if (!target) {
      throw new Error('PRICE_VERSION_NOT_FOUND');
    }
    if (target.status !== 'DRAFT') {
      throw new Error('PRICE_VERSION_NOT_DRAFT');
    }

    const claimed = await this.prisma.price_versions.updateMany({
      where: { id: versionId, status: 'DRAFT' },
      data: {
        status: 'REJECTED',
        reviewed_by_user_id: actorId,
        reviewed_at: new Date(),
        review_note: reviewNote ?? target.review_note,
      },
    });
    if (claimed.count !== 1) {
      throw new ConflictException('PRICE_VERSION_ALREADY_REVIEWED');
    }
    const row = await this.prisma.price_versions.findUniqueOrThrow({
      where: { id: versionId },
    });

    return toPriceVersionRecord(row);
  }

  async findPricingRules(filter: {
    ruleType?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{ rules: PricingRuleRecord[]; total: number }> {
    const where: Prisma.pricing_rulesWhereInput = {
      ...(filter.ruleType ? { rule_type: filter.ruleType } : {}),
      ...(filter.status ? { status: filter.status } : {}),
    };

    const [rules, total] = await Promise.all([
      this.prisma.pricing_rules.findMany({
        where,
        take: filter.limit,
        skip: filter.offset,
        orderBy: [{ created_at: 'desc' }, { version_no: 'desc' }],
        // PR-11: the variant names come in the same query (no N+1).
        include: {
          template_variants: {
            select: {
              standard_size: true,
              ring_templates: { select: { code: true, name: true } },
              materials: { select: { name: true } },
            },
          },
        },
      }),
      this.prisma.pricing_rules.count({ where }),
    ]);

    return {
      rules: rules.map(({ template_variants: variant, ...rule }) => ({
        ...toPricingRuleRecord(rule),
        ...(variant && {
          variant: {
            templateCode: variant.ring_templates.code,
            templateName: variant.ring_templates.name,
            materialName: variant.materials.name,
            standardSize: variant.standard_size.toNumber(),
          },
        }),
      })),
      total,
    };
  }

  async deleteDraftPricingRule(ruleId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM pricing.pricing_rules WHERE id = ${ruleId}::uuid FOR UPDATE`;
      if (!rows[0]) throw new Error('PRICING_RULE_NOT_FOUND');
      if (rows[0].status !== 'DRAFT') throw new Error('PRICING_RULE_NOT_DRAFT');
      await tx.pricing_rules.delete({ where: { id: ruleId } });
    });
  }

  async archivePricingRule(
    ruleId: string,
    actorId: string | undefined,
    expectedActiveRuleId: string,
  ): Promise<PricingRuleRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      const target = await tx.pricing_rules.findUnique({
        where: { id: ruleId },
      });
      if (!target) throw new Error('PRICING_RULE_NOT_FOUND');
      const scope = ruleScope(target);
      if (scope)
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`pricing_rule:${JSON.stringify(scope)}`}, 0))`;
      const current = await tx.pricing_rules.findUnique({
        where: { id: ruleId },
        select: { status: true },
      });
      if (current?.status !== 'ACTIVE' || expectedActiveRuleId !== ruleId) {
        const active = scope
          ? await tx.pricing_rules.findMany({
              where: { ...scope, status: 'ACTIVE' },
              select: { id: true },
              orderBy: { id: 'asc' },
            })
          : [];
        throw new ConflictException(
          `ACTIVE_RULE_CHANGED:${active.length ? active.map((r) => r.id).join(',') : 'NONE'}`,
        );
      }
      // pricing_rules has no archived-by column; the actor is only checked upstream.
      void actorId;
      return tx.pricing_rules.update({
        where: { id: ruleId },
        data: { status: 'ARCHIVED', effective_to: new Date() },
      });
    });
    return toPricingRuleRecord(row);
  }

  async findActiveScopedRule(
    ruleType: ScopedFeeRuleType,
    scope: string,
  ): Promise<PricingRuleRecord | undefined> {
    const column = {
      DELIVERY_FEE: 'delivery_zone_code',
      CANCELLATION_FEE: 'cancellation_stage',
      REDELIVERY_FEE: 'redelivery_reason',
    } as const;
    const row = await this.prisma.pricing_rules.findFirst({
      where: {
        rule_type: ruleType,
        status: 'ACTIVE',
        [column[ruleType]]: scope,
      },
    });
    return row ? toPricingRuleRecord(row) : undefined;
  }

  async getLatestVersionNoForPricingRule(
    ruleType: string,
    code: string,
  ): Promise<number> {
    const latest = await this.prisma.pricing_rules.findFirst({
      where: { rule_type: ruleType, code },
      orderBy: { version_no: 'desc' },
      select: { version_no: true },
    });
    return latest?.version_no ?? 0;
  }

  async createPricingRule(
    data: CreatePricingRuleInput,
  ): Promise<PricingRuleRecord> {
    const row = await this.prisma.pricing_rules.create({
      data: {
        rule_type: data.ruleType,
        code: data.code,
        name: data.name,
        template_variant_id: data.templateVariantId,
        resize_direction: data.resizeDirection,
        delivery_zone_code: data.deliveryZoneCode,
        cancellation_stage: data.cancellationStage,
        redelivery_reason: data.redeliveryReason,
        config_json: data.configJson as Prisma.InputJsonValue,
        version_no: data.versionNo,
        status: data.status,
        effective_from: data.effectiveFrom,
        effective_to: data.effectiveTo,
        created_by_user_id: data.createdByUserId,
      },
    });
    return toPricingRuleRecord(row);
  }

  async activatePricingRule(
    ruleId: string,
    actorId?: string,
    expectedActiveRuleId?: string,
  ): Promise<PricingRuleRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      const target = await tx.pricing_rules.findUnique({
        where: { id: ruleId },
      });
      if (!target) {
        throw new Error('PRICING_RULE_NOT_FOUND');
      }
      if (target.status !== 'DRAFT') {
        throw new Error('PRICING_RULE_NOT_DRAFT');
      }

      // The scope this activation supersedes; undefined when the rule type has no scope key.
      const scope = ruleScope(target);

      if (scope && expectedActiveRuleId) {
        // Serialise activations of the same scope, then compare the active rule.
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`pricing_rule:${JSON.stringify(scope)}`}, 0))`;
      }
      if (expectedActiveRuleId) {
        const active = scope
          ? await tx.pricing_rules.findMany({
              where: { ...scope, status: 'ACTIVE' },
              select: { id: true },
              orderBy: { id: 'asc' },
            })
          : [];
        const activeIds = active.map((r) => r.id);
        const matches =
          expectedActiveRuleId === 'NONE'
            ? activeIds.length === 0
            : activeIds.length === 1 && activeIds[0] === expectedActiveRuleId;
        if (!matches) {
          throw new ConflictException(
            `ACTIVE_RULE_CHANGED:${activeIds.length > 0 ? activeIds.join(',') : 'NONE'}`,
          );
        }
      }

      if (scope) {
        await tx.pricing_rules.updateMany({
          where: { ...scope, status: 'ACTIVE' },
          data: { status: 'ARCHIVED' },
        });
      }

      return tx.pricing_rules.update({
        where: { id: ruleId },
        data: {
          status: 'ACTIVE',
          approved_by_user_id: actorId,
          approved_at: new Date(),
        },
      });
    });

    return toPricingRuleRecord(row);
  }

  async findActiveAmounts(input: ActiveAmountsQuery): Promise<ActiveAmounts> {
    const or: Prisma.price_itemsWhereInput[] = [];
    if (input.variantIds.length > 0) {
      or.push({
        price_type: 'RING_BLANK',
        template_variant_id: { in: input.variantIds },
      });
    }
    if (input.gemstoneOptionIds.length > 0) {
      or.push({
        price_type: 'GEMSTONE',
        gemstone_option_id: { in: input.gemstoneOptionIds },
      });
    }
    if (input.personalizationPackages.length > 0) {
      or.push({
        price_type: 'PERSONALIZATION',
        personalization_package: { in: input.personalizationPackages },
      });
    }
    const versions =
      or.length === 0
        ? []
        : await this.prisma.price_versions.findMany({
            where: {
              status: 'ACTIVE',
              price_items: { status: 'ACTIVE', OR: or },
            },
            include: { price_items: true },
          });
    const blank = new Map<string, number>();
    const gemstone = new Map<string, number>();
    const personalization = new Map<string, number>();
    for (const version of versions) {
      const item = version.price_items;
      const amount = Number(version.amount);
      if (item.price_type === 'RING_BLANK' && item.template_variant_id) {
        blank.set(item.template_variant_id, amount);
      } else if (item.price_type === 'GEMSTONE' && item.gemstone_option_id) {
        gemstone.set(item.gemstone_option_id, amount);
      } else if (
        item.price_type === 'PERSONALIZATION' &&
        item.personalization_package
      ) {
        personalization.set(item.personalization_package, amount);
      }
    }
    return {
      blankByVariantId: blank,
      gemstoneByOptionId: gemstone,
      personalizationByPackage: personalization,
    };
  }
}

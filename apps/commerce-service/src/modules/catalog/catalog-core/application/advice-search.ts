import type {
  AdviceTemplate,
  AdviceTemplateMaterial,
  SearchTemplatesForAdviceRequest,
} from '@app/contracts';
import type { ActiveAmounts } from '../../../pricing/pricing-core/application/pricing.service';
import type { AvailableStock } from '../../../inventory/inventory-core/application/inventory.service';
import type { AdviceTemplateRow } from '../infrastructure/catalog.repository';

export const ADVICE_DEFAULT_LIMIT = 4;
export const ADVICE_MAX_LIMIT = 10;
const NO_PERSONALIZATION = new Set(['', 'NONE', 'UNDECIDED']);

export interface AdviceFilter {
  budgetMaxVnd: number | undefined;
  materialFamilies: ReadonlySet<string>;
  materialCodes: ReadonlySet<string>;
  gemstoneTypes: ReadonlySet<string>;
  personalizationPackage: string | undefined;
  limit: number;
}

const upperSet = (values: string[] | undefined): Set<string> =>
  new Set(
    (values ?? []).map((v) => v.trim().toUpperCase()).filter((v) => v !== ''),
  );

export function toAdviceFilter(
  request: SearchTemplatesForAdviceRequest,
): AdviceFilter {
  const pkg = (request.personalizationPackage ?? '').trim().toUpperCase();
  const budget = request.budgetMaxVnd;
  const limit = request.limit ?? ADVICE_DEFAULT_LIMIT;
  return {
    budgetMaxVnd:
      typeof budget === 'number' && Number.isFinite(budget) && budget > 0
        ? budget
        : undefined,
    materialFamilies: upperSet(request.materialFamilies),
    materialCodes: upperSet(request.materialCodes),
    gemstoneTypes: upperSet(request.gemstoneTypes),
    personalizationPackage: NO_PERSONALIZATION.has(pkg) ? undefined : pkg,
    limit: Math.min(ADVICE_MAX_LIMIT, Math.max(1, Math.trunc(limit) || 1)),
  };
}

/** Ids whose ACTIVE prices are needed to rank the candidates. */
export function priceIdsFor(
  rows: AdviceTemplateRow[],
  filter: AdviceFilter,
): {
  variantIds: string[];
  gemstoneOptionIds: string[];
  personalizationPackages: string[];
} {
  const variantIds: string[] = [];
  const gemstoneOptionIds = new Set<string>();
  for (const row of rows) {
    for (const variant of row.template_variants) {
      variantIds.push(variant.id);
      for (const compat of variant.template_compatibilities) {
        gemstoneOptionIds.add(compat.gemstone_option_id);
      }
    }
  }
  return {
    variantIds,
    gemstoneOptionIds: [...gemstoneOptionIds],
    personalizationPackages: filter.personalizationPackage
      ? [filter.personalizationPackage]
      : [],
  };
}

interface PricedVariant {
  variantId: string;
  material: AdviceTemplateMaterial;
  total: number;
  /** Stone types with an ACTIVE price on this variant (offered, not necessarily priced in). */
  offeredStoneTypes: string[];
  /** Matching stone options with a price; empty when no stone is needed. */
  stoneOptionIds: string[];
}

/**
 * Keeps the templates that match the filter and computes their "price from": the cheapest
 * matching variant = ACTIVE blank price + cheapest matching stone (when a stone type is
 * requested, or a stone group is required) + personalization fee (when requested).
 * Variants or stones without an ACTIVE price are skipped. Cheapest first.
 */
export function rankAdviceTemplates(
  rows: AdviceTemplateRow[],
  amounts: ActiveAmounts,
  filter: AdviceFilter,
  stock?: AvailableStock,
): { items: AdviceTemplate[]; totalMatched: number } {
  const fee = filter.personalizationPackage
    ? (amounts.personalizationByPackage.get(filter.personalizationPackage) ?? 0)
    : 0;
  const matched: AdviceTemplate[] = [];

  for (const row of rows) {
    if (
      filter.personalizationPackage &&
      !row.design_supported_personalization_packages
        .map((p) => p.toUpperCase())
        .includes(filter.personalizationPackage)
    ) {
      continue;
    }
    const stoneRequired = row.gemstone_groups.some((g) => g.is_required);
    const priced: PricedVariant[] = [];

    for (const variant of row.template_variants) {
      const material: AdviceTemplateMaterial = {
        code: variant.materials.code,
        name: variant.materials.name,
        family: (variant.materials.material_family ?? '').toUpperCase(),
      };
      if (!materialMatches(material, filter)) {
        continue;
      }
      const blank = amounts.blankByVariantId.get(variant.id);
      if (blank === undefined) {
        continue;
      }
      const offeredStoneTypes = variant.template_compatibilities
        .filter((c) => amounts.gemstoneByOptionId.has(c.gemstone_option_id))
        .map((c) => c.gemstone_options.stone_type.toUpperCase());
      let stone = 0;
      const stoneOptionIds: string[] = [];
      if (filter.gemstoneTypes.size > 0 || stoneRequired) {
        const prices: number[] = [];
        for (const c of variant.template_compatibilities) {
          const price = amounts.gemstoneByOptionId.get(c.gemstone_option_id);
          if (
            price !== undefined &&
            (filter.gemstoneTypes.size === 0 ||
              filter.gemstoneTypes.has(
                c.gemstone_options.stone_type.toUpperCase(),
              ))
          ) {
            prices.push(price);
            stoneOptionIds.push(c.gemstone_option_id);
          }
        }
        if (prices.length === 0) {
          continue;
        }
        stone = Math.min(...prices);
      }
      priced.push({
        variantId: variant.id,
        material,
        total: blank + stone + fee,
        stoneOptionIds,
        offeredStoneTypes,
      });
    }

    if (priced.length === 0) {
      continue;
    }
    priced.sort((a, b) => a.total - b.total);
    const best = priced[0];
    if (filter.budgetMaxVnd !== undefined && best.total > filter.budgetMaxVnd) {
      continue;
    }
    const seen = new Set<string>();
    matched.push({
      templateId: row.id,
      code: row.code,
      name: row.name,
      description: row.description ?? '',
      stoneLayout: row.stone_layout,
      supportedPersonalizationPackages:
        row.design_supported_personalization_packages,
      priceFromVnd: best.total,
      currency: 'VND',
      priceFromVariantId: best.variantId,
      priceFromMaterial: best.material,
      materials: priced
        .filter((p) =>
          seen.has(p.material.code) ? false : (seen.add(p.material.code), true),
        )
        .map((p) => ({ ...p.material, priceFromVnd: p.total })),
      availability: availabilityOf(priced, stock),
      gemstoneTypes: [...new Set(priced.flatMap((p) => p.offeredStoneTypes))],
    });
  }

  matched.sort(
    (a, b) => a.priceFromVnd - b.priceFromVnd || a.code.localeCompare(b.code),
  );
  return {
    items: matched.slice(0, filter.limit),
    totalMatched: matched.length,
  };
}

/**
 * READY when any matching variant has an available blank and, if it needs a stone, one of its
 * matching stone options is in stock; MADE_TO_ORDER otherwise; '' when stock is unknown.
 */
function availabilityOf(
  priced: PricedVariant[],
  stock: AvailableStock | undefined,
): string {
  if (stock === undefined) {
    return '';
  }
  const ready = priced.some(
    (p) =>
      stock.variantIds.has(p.variantId) &&
      (p.stoneOptionIds.length === 0 ||
        p.stoneOptionIds.some((id) => stock.gemstoneOptionIds.has(id))),
  );
  return ready ? 'READY' : 'MADE_TO_ORDER';
}

function materialMatches(
  material: AdviceTemplateMaterial,
  filter: AdviceFilter,
): boolean {
  if (filter.materialFamilies.size === 0 && filter.materialCodes.size === 0) {
    return true;
  }
  return (
    filter.materialFamilies.has(material.family) ||
    filter.materialCodes.has(material.code.toUpperCase())
  );
}

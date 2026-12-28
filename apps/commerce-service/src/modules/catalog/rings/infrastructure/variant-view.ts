import type { CatalogVariant } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import type { PriceBook } from '../../../shared/price-book/price-book';
import {
  mergeStoneRules,
  readGeometrySpec,
  readStoneRules,
  readStoneRulesOverride,
  stoneCount,
  variantUsage,
} from '../../../shared/ring-configuration';
import type { AvailableStock } from '../../../shared/stock-levels/available-stock';
import type { AssetLinks } from '../../shared/application/catalog-assets.port';
import {
  toMaterialRef,
  toRingSize,
  toRowState,
  type Audience,
} from '../../shared/infrastructure/catalog-views';

export const VARIANT_INCLUDE = {
  materials: true,
  ring_sizes: true,
  ring_templates: { select: { glb_asset_id: true, stone_rules: true } },
} satisfies Prisma.ring_variantsInclude;

export type VariantRow = Prisma.ring_variantsGetPayload<{
  include: typeof VARIANT_INCLUDE;
}>;

export function toVariant(
  row: VariantRow,
  market: { prices: PriceBook; stock: AvailableStock },
  links: AssetLinks,
  audience: Audience,
): CatalogVariant {
  const spec = readGeometrySpec(row.geometry_spec);
  const override = readStoneRulesOverride(row.stone_rules_override);
  const stoneRules = mergeStoneRules(
    readStoneRules(row.ring_templates.stone_rules),
    override,
  );
  const available = market.stock.variants.get(row.id) ?? 0;
  const zoneFiles = new Set(
    (spec.engraving_zones ?? []).flatMap(
      ({ glb_asset_id }) => glb_asset_id?.toLowerCase() ?? [],
    ),
  );
  return {
    variantId: row.id,
    templateId: row.template_id,
    sku: row.sku,
    usage: variantUsage(stoneRules, spec.stone_anchors),
    material: toMaterialRef(row.materials),
    ringSize: toRingSize(row.ring_sizes),
    standardWeightG: row.standard_weight_g.toNumber(),
    stoneCount: stoneCount(spec.stone_anchors),
    glb: links.to(row.glb_asset_override_id ?? row.ring_templates.glb_asset_id),
    geometrySpecJson: JSON.stringify(spec),
    stoneRulesJson: JSON.stringify(stoneRules),
    engravingFiles: [...zoneFiles].map((assetId) => links.to(assetId)),
    blankPriceVnd: market.prices
      .blankPrice({
        variantId: row.id,
        templateId: row.template_id,
        materialId: row.material_id,
        standardWeightG: row.standard_weight_g,
      })
      ?.toString(),
    inStock: available > 0,
    ...(audience === 'ADMIN' && {
      admin: {
        state: toRowState(row),
        stoneRulesOverrideJson:
          override === null ? undefined : JSON.stringify(override),
        glbAssetId: row.glb_asset_override_id ?? undefined,
        laborSource: market.prices.labor(row.id, row.template_id)?.source,
        quantityAvailable: available,
      },
    }),
  };
}

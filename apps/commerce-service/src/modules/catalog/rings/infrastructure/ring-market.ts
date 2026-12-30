import {
  Prisma,
  type gemstones,
  type materials,
  type ring_sizes,
} from '../../../../../generated/prisma/client';
import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { PriceBook } from '../../../shared/price-book/price-book';
import {
  ENGRAVING_TYPES,
  mergeStoneRules,
  variantUsage,
  type EngravingType,
  type EngravingZone,
  type StoneRules,
  type StoneRulesOverride,
} from '../../../shared/ring-configuration';
import {
  availableStock,
  type AvailableStock,
} from '../../../shared/stock-levels/available-stock';
import { RingOffers, type OfferedBlank } from '../domain/ring-offers';
import type { VariantRow } from './variant-view';

/** A variant `v` a customer may choose, whatever its use. */
export const VISIBLE_VARIANT = Prisma.sql`
  catalog.ring_variants v
  JOIN catalog.materials m ON m.id = v.material_id AND m.is_active
  JOIN catalog.ring_sizes s ON s.id = v.ring_size_id AND s.is_active`;

/** The same rule as `variantUsage`, for the pages PostgreSQL has to count. */
export const IS_PRESET = Prisma.sql`(
  t.stone_rules = '{}'::jsonb
  OR jsonb_path_exists(v.geometry_spec, '$.stone_anchors.*[*]'))`;

/** The part of a blank a list needs. A whole geometry is several KB. */
interface BlankRow {
  id: string;
  sku: string;
  template_id: string;
  material_id: string;
  ring_size_id: string;
  standard_weight_g: string;
  stone_rules_override: StoneRulesOverride | null;
  stone_anchors: Record<string, string[]> | null;
  has_engraving: boolean;
  engraving_zones: Pick<EngravingZone, 'types'>[] | null;
}

export type Blank = OfferedBlank & {
  readonly ringSizeId: string;
  /** What can be engraved on it. */
  readonly engravingTypes: readonly EngravingType[];
  readonly hasEngraving: boolean;
};

/** What several templates offer now. */
export interface RingMarket {
  /** Preset blanks on sale, by template id. */
  readonly blanks: ReadonlyMap<string, Blank[]>;
  readonly offers: RingOffers;
  readonly stock: AvailableStock;
  readonly materials: ReadonlyMap<string, materials>;
  readonly ringSizes: ReadonlyMap<string, ring_sizes>;
  /** Active SKUs of an active type. */
  readonly gemstones: readonly gemstones[];
}

/** One round of queries for all these templates. `variants` also get their price and stock. */
export async function loadRingMarket(
  prisma: PrismaService,
  templates: readonly { id: string; stoneRules: StoneRules }[],
  variants: readonly VariantRow[] = [],
): Promise<RingMarket> {
  const templateIds = templates.map(({ id }) => id);
  const [rows, materialRows, sizeRows, stones] = await Promise.all([
    prisma.$queryRaw<BlankRow[]>`
      SELECT v.id, v.sku, v.template_id, v.material_id, v.ring_size_id,
        v.standard_weight_g::text AS standard_weight_g,
        v.stone_rules_override,
        v.geometry_spec -> 'stone_anchors' AS stone_anchors,
        jsonb_path_exists(v.geometry_spec, '$.engraving_zones[*]') AS has_engraving,
        v.geometry_spec -> 'engraving_zones' AS engraving_zones
      FROM ${VISIBLE_VARIANT}
      WHERE v.is_active AND v.template_id = ANY(${templateIds}::uuid[])`,
    prisma.materials.findMany({ where: { is_active: true } }),
    prisma.ring_sizes.findMany({ where: { is_active: true } }),
    prisma.gemstones.findMany({
      where: { is_active: true, gemstone_types: { is_active: true } },
      orderBy: [{ gemstone_type: 'asc' }, { sku: 'asc' }],
    }),
  ]);
  const blanks = new Map<string, Blank[]>();
  for (const { id, stoneRules: rules } of templates) {
    blanks.set(
      id,
      rows
        .filter(({ template_id }) => template_id === id)
        .map((row) => toBlank(row, rules))
        .filter(
          ({ stoneRules, stoneAnchors }) =>
            variantUsage(stoneRules, stoneAnchors) === 'PRESET',
        ),
    );
  }
  const offered = [...blanks.values()].flat();
  const variantIds = [
    ...offered.map(({ variantId }) => variantId),
    ...variants.map(({ id }) => id),
  ];
  const gemstoneIds = stones.map(({ id }) => id);
  const [prices, stock] = await Promise.all([
    PriceBook.load(prisma, {
      at: new Date(),
      templateIds,
      variantIds,
      gemstoneIds,
      materialIds: [
        ...offered.map(({ materialId }) => materialId),
        ...variants.map(({ material_id }) => material_id),
      ],
      engravingTypes: ENGRAVING_TYPES,
    }),
    availableStock(prisma, { variantIds, gemstoneIds }),
  ]);
  return {
    blanks,
    offers: new RingOffers(stones.map(toOfferedStone), prices, stock),
    stock,
    materials: new Map(materialRows.map((row) => [row.id, row])),
    ringSizes: new Map(sizeRows.map((row) => [row.id, row])),
    gemstones: stones,
  };
}

function toBlank(row: BlankRow, rules: StoneRules): Blank {
  const zones = row.engraving_zones ?? [];
  return {
    variantId: row.id,
    sku: row.sku,
    templateId: row.template_id,
    materialId: row.material_id,
    ringSizeId: row.ring_size_id,
    standardWeightG: row.standard_weight_g,
    stoneRules: mergeStoneRules(rules, row.stone_rules_override),
    stoneAnchors: row.stone_anchors ?? {},
    hasEngraving: row.has_engraving,
    engravingTypes: ENGRAVING_TYPES.filter((type) =>
      zones.some(({ types }) => types?.includes(type) ?? true),
    ),
  };
}

function toOfferedStone(row: gemstones) {
  return {
    gemstoneId: row.id,
    gemstoneType: row.gemstone_type,
    shape: row.shape,
    lengthMm: row.length_mm.toNumber(),
    widthMm: row.width_mm.toNumber(),
  };
}

import { Injectable } from '@nestjs/common';
import type {
  CatalogIssue,
  CatalogTemplate,
  CatalogTemplateDetail,
  CatalogVariant,
} from '@app/contracts';
import {
  Prisma,
  type gemstones,
  type materials,
  type ring_sizes,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { PriceBook } from '../../../shared/price-book/price-book';
import {
  mergeStoneRules,
  readGeometrySchema,
  readStoneRules,
  RingConfigurationReader,
  variantUsage,
  type RingConfiguration,
  type StoneRules,
  type StoneRulesOverride,
} from '../../../shared/ring-configuration';
import {
  availableStock,
  type AvailableStock,
} from '../../../shared/stock-levels/available-stock';
import { AssetLinks } from '../../shared/application/catalog-assets.port';
import {
  toGemstone,
  toGemstoneType,
  toMaterial,
  toMaterialRef,
  toRingSize,
  toRowState,
  type Audience,
} from '../../shared/infrastructure/catalog-views';
import type {
  RingCatalogReader,
  TemplateQuery,
  VariantQuery,
} from '../application/ring-catalog.reader.port';
import { publishIssues } from '../domain/publish-check';
import { RingOffers, type OfferedBlank } from '../domain/ring-offers';
import { toVariant, VARIANT_INCLUDE, type VariantRow } from './variant-view';

const TEMPLATE_INCLUDE = {
  _count: { select: { ring_variants: true } },
} satisfies Prisma.ring_templatesInclude;

type TemplateRow = Prisma.ring_templatesGetPayload<{
  include: typeof TEMPLATE_INCLUDE;
}>;

/** A variant `v` a customer may choose, whatever its use. */
const VISIBLE_VARIANT = Prisma.sql`
  catalog.ring_variants v
  JOIN catalog.materials m ON m.id = v.material_id AND m.is_active
  JOIN catalog.ring_sizes s ON s.id = v.ring_size_id AND s.is_active`;

/** The same rule as `variantUsage`, for the pages PostgreSQL has to count. */
const IS_PRESET = Prisma.sql`(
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
}

type Blank = OfferedBlank & { ringSizeId: string; hasEngraving: boolean };

/** What several templates offer now. */
interface Market {
  /** Preset blanks on sale, by template id. */
  blanks: ReadonlyMap<string, Blank[]>;
  offers: RingOffers;
  stock: AvailableStock;
  materials: ReadonlyMap<string, materials>;
  ringSizes: ReadonlyMap<string, ring_sizes>;
  /** Active SKUs of an active type. */
  gemstones: readonly gemstones[];
}

@Injectable()
export class PrismaRingCatalogReader implements RingCatalogReader {
  constructor(private readonly prisma: PrismaService) {}

  async listTemplates(query: TemplateQuery, audience: Audience) {
    const { ids, total } =
      audience === 'PUBLIC'
        ? await this.publishedIds(query)
        : await this.adminIds(query);
    const rows = await this.prisma.ring_templates.findMany({
      where: { id: { in: ids } },
      include: TEMPLATE_INCLUDE,
    });
    const market = await this.market(rows.map(withRules));
    const links = new AssetLinks();
    return {
      items: inOrder(rows, ids).map((row) =>
        toTemplate(row, market, links, audience),
      ),
      total,
      links: links.all,
    };
  }

  async findTemplate(id: string, audience: Audience) {
    const row = await this.prisma.ring_templates.findUnique({
      where: { id, is_active: audience === 'PUBLIC' ? true : undefined },
      include: TEMPLATE_INCLUDE,
    });
    if (row === null) return null;
    const variants =
      audience === 'ADMIN'
        ? await this.prisma.ring_variants.findMany({
            where: { template_id: id },
            include: VARIANT_INCLUDE,
            orderBy: VARIANT_ORDER,
          })
        : [];
    const market = await this.market([withRules(row)], variants);
    const links = new AssetLinks();
    const detail = await this.toDetail(row, market, links, audience);
    if (audience === 'ADMIN') {
      detail.variants = variants.map((variant) =>
        toVariant(
          variant,
          { prices: market.offers.prices, stock: market.stock },
          links,
          audience,
        ),
      );
      detail.publishIssues = toPublishIssues(
        market,
        row.id,
        row.gallery_asset_ids.length,
      );
    }
    return { detail, links: links.all };
  }

  async listPublicVariants(query: VariantQuery) {
    const template = await this.prisma.ring_templates.findUnique({
      where: { id: query.templateId, is_active: true },
      select: { id: true },
    });
    if (template === null) return null;
    const from = Prisma.sql`
      FROM ${VISIBLE_VARIANT}
      JOIN catalog.ring_templates t ON t.id = v.template_id
      WHERE v.is_active AND v.template_id = ${query.templateId}::uuid
        ${choiceFilter(query)}
        ${query.usage === undefined ? Prisma.empty : Prisma.sql`AND ${IS_PRESET} = ${query.usage === 'PRESET'}`}`;
    const [page, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT v.id ${from}
        ORDER BY m.code, s.inner_diameter_mm, v.sku
        LIMIT ${query.take} OFFSET ${query.skip}`,
      this.prisma.$queryRaw<[{ total: number }]>`
        SELECT count(*)::int AS total ${from}`,
    ]);
    const view = await this.variantViews(
      page.map(({ id }) => id),
      'PUBLIC',
    );
    return { ...view, total };
  }

  variants(ids: readonly string[]) {
    return this.variantViews(ids, 'ADMIN');
  }

  configuration(
    ringVariantId: string,
    gemstoneIds: readonly string[],
  ): Promise<RingConfiguration> {
    return new RingConfigurationReader(this.prisma).load(
      ringVariantId,
      gemstoneIds,
    );
  }

  async publishIssues(
    ...[templateId, next]: Parameters<RingCatalogReader['publishIssues']>
  ): Promise<CatalogIssue[]> {
    const market = await this.market([
      { id: templateId, stoneRules: next.stoneRules },
    ]);
    return toPublishIssues(market, templateId, next.galleryImages);
  }

  /** Published, and with a Preset ring to buy. A ring that is sold out stays in the list. */
  private async publishedIds(
    query: TemplateQuery,
  ): Promise<{ ids: string[]; total: number }> {
    const search =
      query.search === undefined
        ? Prisma.empty
        : Prisma.sql`AND (strpos(lower(t.code), lower(${query.search})) > 0
            OR strpos(lower(t.name), lower(${query.search})) > 0)`;
    const from = Prisma.sql`
      FROM catalog.ring_templates t
      WHERE t.is_active ${search}
        AND EXISTS (
          SELECT 1 FROM ${VISIBLE_VARIANT}
          WHERE v.template_id = t.id AND v.is_active AND ${IS_PRESET}
            ${choiceFilter(query)})`;
    const [rows, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT t.id ${from}
        ORDER BY t.created_at DESC, t.id DESC
        LIMIT ${query.take} OFFSET ${query.skip}`,
      this.prisma.$queryRaw<[{ total: number }]>`
        SELECT count(*)::int AS total ${from}`,
    ]);
    return { ids: rows.map(({ id }) => id), total };
  }

  private async adminIds(
    query: TemplateQuery,
  ): Promise<{ ids: string[]; total: number }> {
    const text = { contains: query.search, mode: 'insensitive' } as const;
    const where: Prisma.ring_templatesWhereInput = {
      is_active: query.isActive,
      ...(query.search !== undefined && {
        OR: [{ code: text }, { name: text }],
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.ring_templates.findMany({
        where,
        select: { id: true },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: query.skip,
        take: query.take,
      }),
      this.prisma.ring_templates.count({ where }),
    ]);
    return { ids: rows.map(({ id }) => id), total };
  }

  /** One round of queries for all these templates. `variants` also get their price and stock. */
  private async market(
    templates: readonly { id: string; stoneRules: StoneRules }[],
    variants: readonly VariantRow[] = [],
  ): Promise<Market> {
    const templateIds = templates.map(({ id }) => id);
    const [rows, materialRows, sizeRows, stones] = await Promise.all([
      this.prisma.$queryRaw<BlankRow[]>`
        SELECT v.id, v.sku, v.template_id, v.material_id, v.ring_size_id,
          v.standard_weight_g::text AS standard_weight_g,
          v.stone_rules_override,
          v.geometry_spec -> 'stone_anchors' AS stone_anchors,
          jsonb_path_exists(v.geometry_spec, '$.engraving_zones[*]') AS has_engraving
        FROM ${VISIBLE_VARIANT}
        WHERE v.is_active AND v.template_id = ANY(${templateIds}::uuid[])`,
      this.prisma.materials.findMany({ where: { is_active: true } }),
      this.prisma.ring_sizes.findMany({ where: { is_active: true } }),
      this.prisma.gemstones.findMany({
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
      PriceBook.load(this.prisma, {
        at: new Date(),
        templateIds,
        variantIds,
        gemstoneIds,
        materialIds: [
          ...offered.map(({ materialId }) => materialId),
          ...variants.map(({ material_id }) => material_id),
        ],
      }),
      availableStock(this.prisma, { variantIds, gemstoneIds }),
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

  private async toDetail(
    row: TemplateRow,
    market: Market,
    links: AssetLinks,
    audience: Audience,
  ): Promise<CatalogTemplateDetail> {
    const { offers, stock } = market;
    const blanks = market.blanks.get(row.id) ?? [];
    const stoneRules = readStoneRules(row.stone_rules);
    // An override can allow a stone the template does not.
    const rules = [
      ...new Set(
        [stoneRules, ...blanks.map((blank) => blank.stoneRules)].flatMap(
          (groups) => Object.values(groups),
        ),
      ),
    ];
    const fitting = new Set(
      rules.flatMap((rule) =>
        offers.stonesFor(rule).map(({ gemstoneId }) => gemstoneId),
      ),
    );
    const types = await this.prisma.gemstone_types.findMany({
      where: {
        is_active: true,
        code: { in: rules.flatMap((rule) => rule.allowed_stone_types) },
      },
      orderBy: { code: 'asc' },
    });
    return {
      template: toTemplate(row, market, links, audience),
      gallery: row.gallery_asset_ids.map((id) => links.to(id)),
      glb: links.to(row.glb_asset_id),
      geometrySchemaJson: JSON.stringify(row.geometry_schema),
      stoneRulesJson: JSON.stringify(stoneRules),
      materials: chosen(market.materials, blanks, 'materialId')
        .sort((a, b) => (a.code < b.code ? -1 : 1))
        .map((material) => toMaterial(material, offers.prices, audience)),
      ringSizes: chosen(market.ringSizes, blanks, 'ringSizeId')
        .map(toRingSize)
        .sort((a, b) => a.innerDiameterMm - b.innerDiameterMm),
      gemstoneTypes: types.map((type) => toGemstoneType(type, audience)),
      gemstones: market.gemstones
        .filter(({ id }) => fitting.has(id))
        .map((gemstone) =>
          toGemstone(
            gemstone,
            { prices: offers.prices, stock },
            links,
            audience,
          ),
        ),
    };
  }

  private async variantViews(ids: readonly string[], audience: Audience) {
    const rows = await this.prisma.ring_variants.findMany({
      where: { id: { in: [...ids] } },
      include: VARIANT_INCLUDE,
    });
    const [prices, stock] = await Promise.all([
      PriceBook.load(this.prisma, {
        at: new Date(),
        materialIds: rows.map(({ material_id }) => material_id),
        templateIds: rows.map(({ template_id }) => template_id),
        variantIds: ids,
      }),
      availableStock(this.prisma, { variantIds: ids }),
    ]);
    const links = new AssetLinks();
    const items: CatalogVariant[] = inOrder(rows, ids).map((row) =>
      toVariant(row, { prices, stock }, links, audience),
    );
    return { items, links: links.all };
  }
}

const VARIANT_ORDER: Prisma.ring_variantsOrderByWithRelationInput[] = [
  { materials: { code: 'asc' } },
  { ring_sizes: { inner_diameter_mm: 'asc' } },
  { sku: 'asc' },
];

function choiceFilter(query: {
  readonly materialId: string | undefined;
  readonly ringSizeId: string | undefined;
}): Prisma.Sql {
  const { materialId, ringSizeId } = query;
  return Prisma.sql`
    ${materialId === undefined ? Prisma.empty : Prisma.sql`AND v.material_id = ${materialId}::uuid`}
    ${ringSizeId === undefined ? Prisma.empty : Prisma.sql`AND v.ring_size_id = ${ringSizeId}::uuid`}`;
}

function withRules(row: TemplateRow) {
  return { id: row.id, stoneRules: readStoneRules(row.stone_rules) };
}

function toBlank(row: BlankRow, rules: StoneRules): Blank {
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

function toPublishIssues(
  market: Market,
  templateId: string,
  galleryImages: number,
): CatalogIssue[] {
  return publishIssues({
    galleryImages,
    blanks: market.blanks.get(templateId) ?? [],
    materialNames: new Map(
      [...market.materials.values()].map(({ id, name }) => [id, name]),
    ),
    offers: market.offers,
  });
}

function toTemplate(
  row: TemplateRow,
  market: Market,
  links: AssetLinks,
  audience: Audience,
): CatalogTemplate {
  const blanks = market.blanks.get(row.id) ?? [];
  const [cover] = row.gallery_asset_ids;
  return {
    templateId: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? undefined,
    coverImage: cover === undefined ? undefined : links.to(cover),
    ringType: readGeometrySchema(row.geometry_schema).ring_type,
    hasStones: Object.keys(readStoneRules(row.stone_rules)).length > 0,
    hasEngraving: blanks.some(({ hasEngraving }) => hasEngraving),
    priceFromVnd: market.offers.priceFrom(blanks)?.toString(),
    inStock: market.offers.inStock(blanks),
    materials: chosen(market.materials, blanks, 'materialId')
      .map(toMaterialRef)
      .sort((a, b) => (a.code < b.code ? -1 : 1)),
    ...(audience === 'ADMIN' && {
      state: toRowState(row),
      variantCount: row._count.ring_variants,
    }),
  };
}

/** The rows these blanks point to, once each. */
function chosen<Row>(
  rows: ReadonlyMap<string, Row>,
  blanks: readonly Blank[],
  key: 'materialId' | 'ringSizeId',
): Row[] {
  return [...new Set(blanks.map((blank) => blank[key]))].flatMap(
    (id) => rows.get(id) ?? [],
  );
}

function inOrder<Row extends { id: string }>(
  rows: readonly Row[],
  ids: readonly string[],
): Row[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

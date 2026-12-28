import type { Prisma } from '../../../../generated/prisma/client';
import type { V3Client } from '../v3-client';
import {
  readGeometrySpec,
  readStoneRules,
  readStoneRulesOverride,
} from './stored-json';
import { mergeStoneRules, variantUsage } from './stone-rules';
import type {
  ConfiguredGemstone,
  ConfiguredVariant,
  RingConfiguration,
} from './ring-configuration.types';

type VariantRow = Prisma.ring_variantsGetPayload<{
  include: { ring_templates: true; materials: true; ring_sizes: true };
}>;

/** Loads what `checkConfiguration` and a price estimate need, inactive rows included. */
export class RingConfigurationReader {
  constructor(private readonly client: V3Client) {}

  async load(
    ringVariantId: string,
    gemstoneIds: readonly string[],
  ): Promise<RingConfiguration> {
    const { variants, gemstones } = await this.loadMany(
      [ringVariantId],
      gemstoneIds,
    );
    return { variant: variants.get(ringVariantId) ?? null, gemstones };
  }

  async loadMany(
    ringVariantIds: readonly string[],
    gemstoneIds: readonly string[],
  ): Promise<{
    variants: ReadonlyMap<string, ConfiguredVariant>;
    gemstones: ReadonlyMap<string, ConfiguredGemstone>;
  }> {
    const variants = await this.variants(ringVariantIds);
    const gemstones = await this.gemstones(gemstoneIds);
    return { variants, gemstones };
  }

  private async variants(
    ids: readonly string[],
  ): Promise<Map<string, ConfiguredVariant>> {
    if (ids.length === 0) return new Map();
    const rows = await this.client.ring_variants.findMany({
      where: { id: { in: [...new Set(ids)] } },
      include: { ring_templates: true, materials: true, ring_sizes: true },
    });
    return new Map(rows.map((row) => [row.id, this.toVariant(row)]));
  }

  private toVariant(row: VariantRow): ConfiguredVariant {
    const spec = readGeometrySpec(row.geometry_spec);
    const stoneRules = mergeStoneRules(
      readStoneRules(row.ring_templates.stone_rules),
      readStoneRulesOverride(row.stone_rules_override),
    );
    const stoneAnchors = spec.stone_anchors ?? {};
    return {
      variantId: row.id,
      sku: row.sku,
      templateId: row.template_id,
      templateCode: row.ring_templates.code,
      templateName: row.ring_templates.name,
      materialId: row.material_id,
      materialName: row.materials.name,
      ringSizeId: row.ring_size_id,
      ringSizeCode: row.ring_sizes.code,
      innerDiameterMm: row.ring_sizes.inner_diameter_mm.toNumber(),
      standardWeightG: row.standard_weight_g.toString(),
      usage: variantUsage(stoneRules, stoneAnchors),
      stoneRules,
      stoneAnchors,
      blockedPairs: spec.blocked_pairs ?? [],
      engravingZones: spec.engraving_zones ?? [],
      isActive: row.is_active,
      isTemplateActive: row.ring_templates.is_active,
      isMaterialActive: row.materials.is_active,
      isRingSizeActive: row.ring_sizes.is_active,
    };
  }

  private async gemstones(
    ids: readonly string[],
  ): Promise<Map<string, ConfiguredGemstone>> {
    if (ids.length === 0) return new Map();
    const rows = await this.client.gemstones.findMany({
      where: { id: { in: [...new Set(ids)] } },
      include: { gemstone_types: { select: { is_active: true } } },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        {
          gemstoneId: row.id,
          sku: row.sku,
          name: row.name,
          gemstoneType: row.gemstone_type,
          shape: row.shape,
          lengthMm: row.length_mm.toNumber(),
          widthMm: row.width_mm.toNumber(),
          isActive: row.is_active && row.gemstone_types.is_active,
        },
      ]),
    );
  }
}

import { Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  RING_SIGNATURE_TYPES,
  type MemoryRing,
  type RingSignature,
  type RingSignatureType,
  type ScannedEngraving,
  type ScannedRing,
} from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { readSnapshot } from '../../../shared/orders/design-snapshot';
import { readGeometrySpec } from '../../../shared/ring-configuration/stored-json';
import type { DesignConfig } from '../../../shared/ring-designs/design-config';
import { readStoredConfig } from '../../../shared/ring-designs/design-config-json';
import { toWirePlacement } from '../../../shared/ring-designs/wire-placement';
import type {
  MemoryRingReader,
  ScannableWave,
} from '../application/memory-ring.reader';

@Injectable()
export class PrismaMemoryRingReader implements MemoryRingReader {
  constructor(private readonly prisma: PrismaService) {}

  async own(
    customerId: string,
    ringItemIds?: readonly string[],
  ): Promise<MemoryRing[]> {
    const rows = await this.prisma.ring_items.findMany({
      where: {
        orders: { customer_id: customerId },
        id: ringItemIds && { in: [...ringItemIds] },
      },
      include: { orders: { select: { order_code: true } } },
      orderBy: [
        { orders: { created_at: 'desc' } },
        { order_id: 'asc' },
        { item_no: 'asc' },
      ],
    });
    return rows.map((row) => {
      const design = readSnapshot(row.design_snapshot);
      return {
        ringItemId: row.id,
        orderId: row.order_id,
        orderCode: row.orders.order_code,
        itemNo: row.item_no,
        templateName: design.templateName,
        materialName: design.materialName,
        ringSizeCode: design.ringSizeCode,
        serialNo: row.serial_no ?? undefined,
      };
    });
  }

  async scannable(ringItemIds: readonly string[]): Promise<ScannableWave[]> {
    const rows = await this.prisma.ring_engravings.findMany({
      where: {
        ring_item_id: { in: [...ringItemIds] },
        engraving_type: 'SOUNDWAVE',
        artwork_asset_id: { not: null },
      },
      select: { ring_item_id: true, artwork_asset_id: true },
      orderBy: { zone_code: 'asc' },
    });
    return ringItemIds.flatMap((ringItemId) =>
      rows.flatMap(({ ring_item_id, artwork_asset_id }) =>
        ring_item_id === ringItemId && artwork_asset_id
          ? [{ ringItemId, artworkAssetId: artwork_asset_id }]
          : [],
      ),
    );
  }

  async scanned({
    ringItemId,
    artworkAssetId,
  }: ScannableWave): Promise<ScannedRing | undefined> {
    const row = await this.prisma.ring_items.findUnique({
      where: { id: ringItemId },
      include: {
        ring_engravings: {
          where: {
            engraving_type: 'SOUNDWAVE',
            artwork_asset_id: artworkAssetId,
          },
          orderBy: { zone_code: 'asc' },
          take: 1,
        },
      },
    });
    if (!row) return undefined;
    const ordered = readSnapshot(row.design_snapshot);
    // Prisma takes the partial unique index for "at most one", so they are read by themselves.
    const [parts, config] = await Promise.all([
      this.prisma.ring_item_components.findMany({
        where: { ring_item_id: ringItemId },
        include: {
          gemstones: { select: { name: true } },
          ring_variants: { select: { template_id: true, material_id: true } },
        },
        orderBy: [{ position_code: 'asc' }, { id: 'asc' }],
      }),
      this.configOf(ordered.designId),
    ]);
    const variant = parts.find((part) => part.ring_variants)?.ring_variants;
    const materialId = variant?.material_id ?? config?.materialId;
    const material = materialId
      ? await this.prisma.materials.findUnique({ where: { id: materialId } })
      : null;
    const [wave] = row.ring_engravings;
    return {
      designType: ordered.designType,
      templateId: variant?.template_id,
      templateName: ordered.templateName,
      materialId,
      materialName: ordered.materialName,
      materialColorHex: material?.render_color_hex,
      ringSizeCode: ordered.ringSizeCode,
      model: ordered.glbAssetId ? { assetId: ordered.glbAssetId } : undefined,
      glbScale: config?.glbScale,
      stones: parts.flatMap(({ gemstone_id, gemstones, ...part }) =>
        gemstone_id && gemstones
          ? [
              {
                positionCode: part.position_code ?? '',
                gemstoneId: gemstone_id,
                name: gemstones.name,
                quantity: part.quantity,
                placements: config?.stones
                  .find(
                    ({ positionCode }) => positionCode === part.position_code,
                  )
                  ?.placements.map(toWirePlacement),
              },
            ]
          : [],
      ),
      engraving: wave?.artwork_asset_id
        ? engravingOf(wave.zone_code, wave.artwork_asset_id, config)
        : undefined,
    };
  }

  async signature(ringItemId: string): Promise<RingSignature> {
    const [engravings, blank] = await Promise.all([
      this.prisma.ring_engravings.findMany({
        where: {
          ring_item_id: ringItemId,
          engraving_type: { in: [...RING_SIGNATURE_TYPES] },
          artwork_asset_id: { not: null },
        },
        select: {
          zone_code: true,
          engraving_type: true,
          artwork_asset_id: true,
        },
        orderBy: { zone_code: 'asc' },
      }),
      this.prisma.ring_item_components.findFirst({
        where: { ring_item_id: ringItemId, ring_variant_id: { not: null } },
        select: { ring_variants: { select: { geometry_spec: true } } },
      }),
    ]);
    const zones = blank?.ring_variants
      ? readGeometrySpec(blank.ring_variants.geometry_spec).engraving_zones
      : undefined;
    // The catalog lists the main zone of a ring first.
    const main = zones?.find(({ code }) =>
      engravings.some(({ zone_code }) => zone_code === code),
    );
    const shown =
      engravings.find(({ zone_code }) => zone_code === main?.code) ??
      engravings[0];
    return shown?.artwork_asset_id
      ? {
          engravingType: shown.engraving_type as RingSignatureType,
          artworkAssetId: shown.artwork_asset_id,
        }
      : {};
  }

  async usedFiles(assetIds: readonly string[]): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT wanted.id FROM unnest(${[...assetIds]}::uuid[]) AS wanted (id)
      WHERE EXISTS (
          SELECT 1 FROM after_sales.claims c
          WHERE wanted.id = ANY (c.evidence_asset_ids))
        OR EXISTS (
          SELECT 1 FROM personalization.engraving_sources s
          WHERE wanted.id IN (s.raw_asset_id, s.processed_asset_id))`;
    return rows.map(({ id }) => id);
  }

  private async configOf(
    designId: string | undefined,
  ): Promise<DesignConfig | undefined> {
    if (!designId || !isUUID(designId)) return undefined;
    const design = await this.prisma.ring_designs.findUnique({
      where: { id: designId },
      select: { design_config: true },
    });
    return design ? readStoredConfig(design.design_config) : undefined;
  }
}

/** Only the sound wave: a text or a fingerprint is nothing for everybody with a camera. */
function engravingOf(
  zoneCode: string,
  artworkAssetId: string,
  config: DesignConfig | undefined,
): ScannedEngraving {
  const designed = config?.engravings.find(
    (engraving) =>
      engraving.engravingType === 'SOUNDWAVE' &&
      engraving.zoneCode === zoneCode,
  );
  const placement = designed?.placement;
  return {
    zoneCode,
    style: designed?.engravingType === 'SOUNDWAVE' ? designed.style : undefined,
    artwork: { assetId: artworkAssetId },
    placement: placement && toWirePlacement(placement),
    widthMm: placement?.widthMm,
  };
}

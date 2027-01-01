import { randomUUID } from 'node:crypto';
import { SOUNDWAVE_SEGMENT_MS } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { DEFAULT_TEXT_HEIGHT_MM } from '../../../shared/engraving-text/draw-text';
import {
  DEFAULT_ENGRAVING_FONT,
  normalizeText,
} from '../../../shared/engraving-text/engraving-fonts';
import type { BoughtNow } from '../../../shared/orders/design-snapshot';
import type { Engraving } from '../../../shared/ring-designs/design-config';
import { toStoredLines } from '../../../shared/ring-designs/price-lines-json';
import {
  toJson,
  type StoredSnapshot,
} from '../../shared/infrastructure/stored-order-json';
import type { OrderedLine } from '../domain/new-order';

export interface RingFacts {
  readonly weightG?: number;
  readonly glbAssetId?: string;
}

interface RingRows {
  readonly rings: Prisma.ring_itemsCreateManyInput[];
  readonly components: Prisma.ring_item_componentsCreateManyInput[];
  readonly engravings: Prisma.ring_engravingsCreateManyInput[];
}

/** A line of two becomes two rings, each with its own parts and engravings (ORD-01). */
export function ringRows(
  orderId: string,
  lines: readonly OrderedLine[],
  facts: ReadonlyMap<string, RingFacts>,
  boughtNow: BoughtNow | undefined,
  now: Date,
): RingRows {
  const rows: RingRows = { rings: [], components: [], engravings: [] };
  for (const line of lines) {
    const snapshot = toSnapshot(
      line,
      facts.get(line.designId) ?? {},
      boughtNow,
    );
    for (let count = 0; count < line.quantity; count += 1) {
      const id = randomUUID();
      rows.rings.push({
        id,
        order_id: orderId,
        item_no: rows.rings.length + 1,
        quote_id: line.quoteId,
        design_snapshot: snapshot,
        price_vnd: line.unitVnd,
        price_snapshot: {
          lines: toStoredLines(line.priceLines),
          total_vnd: Number(line.unitVnd),
        },
        created_at: now,
        updated_at: now,
      });
      rows.components.push(...componentRows(id, line));
      rows.engravings.push(
        ...line.engravings.map(({ engraving, artworkAssetId }) => ({
          ring_item_id: id,
          engraving_type: engraving.engravingType,
          zone_code: engraving.zoneCode,
          ...contentOf(engraving),
          artwork_asset_id: artworkAssetId,
          // A fingerprint is drawn and confirmed after the deposit.
          status:
            engraving.engravingType === 'FINGERPRINT'
              ? 'WAITING_CONTENT'
              : 'WAITING_CONFIRM',
          updated_at: now,
        })),
      );
    }
  }
  return rows;
}

function componentRows(
  ringItemId: string,
  { blankVariantId, stones }: OrderedLine,
): Prisma.ring_item_componentsCreateManyInput[] {
  return [
    {
      ring_item_id: ringItemId,
      component_type: blankVariantId ? 'PRESET_BLANK' : 'CUSTOM_BLANK',
      ring_variant_id: blankVariantId,
      quantity: 1,
    },
    ...stones.map(({ positionCode, gemstoneId, quantity }) => ({
      ring_item_id: ringItemId,
      component_type: 'GEMSTONE',
      gemstone_id: gemstoneId,
      position_code: positionCode,
      quantity,
    })),
  ];
}

function toSnapshot(
  line: OrderedLine,
  { weightG, glbAssetId }: RingFacts,
  boughtNow: BoughtNow | undefined,
): Prisma.InputJsonObject {
  const stones: Record<string, string> = {};
  for (const { positionCode, sku, quantity } of line.stones) {
    const before = stones[positionCode];
    stones[positionCode] =
      `${before === undefined ? '' : `${before}, `}${sku} x${quantity}`;
  }
  return toJson({
    design_id: line.designId,
    bought_now: boughtNow,
    design_type: line.designType,
    template: line.templateName,
    material: line.materialName,
    ring_size: line.ringSizeCode,
    weight_g: weightG,
    glb_asset_id: glbAssetId,
    stones,
    engravings: line.engravings.map(({ engraving }) => ({
      type: engraving.engravingType,
      zone: engraving.zoneCode,
    })),
  } satisfies StoredSnapshot);
}

/** `engraving_config` with its stored keys (Personalization document, 3.4). */
function contentOf(engraving: Engraving) {
  switch (engraving.engravingType) {
    case 'TEXT':
      return {
        text_content: normalizeText(engraving.text),
        engraving_config: {
          font: engraving.font ?? DEFAULT_ENGRAVING_FONT,
          height_mm: engraving.heightMm ?? DEFAULT_TEXT_HEIGHT_MM,
          rotation_deg: 0,
        },
      };
    case 'SOUNDWAVE':
      return {
        engraving_source_id: engraving.engravingSourceId,
        engraving_config: toJson({
          style: engraving.style,
          segment_start_ms: engraving.segmentStartMs,
          segment_end_ms: engraving.segmentStartMs + SOUNDWAVE_SEGMENT_MS,
          width_mm: engraving.placement?.widthMm,
        }),
      };
    case 'FINGERPRINT':
      return {
        engraving_source_id: engraving.engravingSourceId,
        engraving_config: toJson({
          style: engraving.style,
          width_mm: engraving.placement?.widthMm,
        }),
      };
  }
}

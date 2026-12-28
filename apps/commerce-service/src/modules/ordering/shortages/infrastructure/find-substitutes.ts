import type { GemstoneOrigin } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PriceBook } from '../../../shared/price-book/price-book';
import {
  gemstoneFits,
  RingConfigurationReader,
  type StoneGroupRule,
} from '../../../shared/ring-configuration';
import { readStoredLines } from '../../../shared/ring-designs/price-lines-json';
import { PART_NAMES } from '../../../shared/stock-levels/part-name';
import { unclaimedStones } from '../../../shared/stock-levels/hold-stock';
import type { V3Client } from '../../../shared/v3-client';
import { readSnapshot } from '../../shared/infrastructure/stored-order-json';
import type { Substitute } from '../application/shortage.repository';
import {
  priceDifference,
  type MissingStone,
  type PricedStone,
} from '../domain/swap-stone';

/** A part of a ring, with the ring. */
export const PART_OF_RING = {
  ...PART_NAMES,
  ring_items: true,
} satisfies Prisma.ring_item_componentsInclude;

export type RingPart = Prisma.ring_item_componentsGetPayload<{
  include: typeof PART_OF_RING;
}>;

export interface FoundSubstitute {
  readonly shown: Substitute;
  readonly priced: PricedStone;
}

/** Undefined for a blank. */
export function missingStoneOf(part: RingPart): MissingStone | undefined {
  const { gemstone_id: gemstoneId, position_code: positionCode } = part;
  if (!gemstoneId || !positionCode) return undefined;
  return { gemstoneId, positionCode, quantity: part.quantity };
}

export function linesOf({ ring_items: ring }: RingPart) {
  return readStoredLines((ring.price_snapshot as { lines?: unknown }).lines);
}

/**
 * Stones of the same shape and size that can take the place of all stones of this part: on sale, with a
 * price, allowed there, and enough of them that no other paid ring needs. The dearest first.
 */
export async function findSubstitutes(
  client: V3Client,
  part: RingPart,
  now: Date,
): Promise<FoundSubstitute[]> {
  const missing = missingStoneOf(part);
  if (!missing) return [];
  // Some of its stones are in the ring already: two kinds in one position is not the same ring.
  const used = await client.stock_allocations.count({
    where: {
      ring_item_component_id: part.id,
      status: { in: ['RESERVED', 'ISSUED'] },
    },
  });
  if (used > 0) return [];
  const old = await client.gemstones.findUniqueOrThrow({
    where: { id: missing.gemstoneId },
  });
  const stones = await client.gemstones.findMany({
    where: {
      id: { not: old.id },
      shape: old.shape,
      length_mm: old.length_mm,
      width_mm: old.width_mm,
      is_active: true,
      gemstone_types: { is_active: true },
    },
    orderBy: { sku: 'asc' },
  });
  const gemstoneIds = stones.map(({ id }) => id);
  const rule = await stoneRule(client, part.ring_items, missing.positionCode);
  const prices = await PriceBook.load(client, { at: now, gemstoneIds });
  const free = await unclaimedStones(client, gemstoneIds);
  const lines = linesOf(part);
  return stones
    .flatMap((stone): FoundSubstitute[] => {
      const price = prices.gemstone(stone.id);
      const size = {
        lengthMm: stone.length_mm.toNumber(),
        widthMm: stone.width_mm.toNumber(),
      };
      const fits = rule
        ? gemstoneFits(rule, {
            gemstoneType: stone.gemstone_type,
            shape: stone.shape,
            ...size,
          })
        : stone.gemstone_type === old.gemstone_type;
      const isEnough = (free.get(stone.id) ?? 0) >= missing.quantity;
      if (!price || !fits || !isEnough) return [];
      const priced: PricedStone = {
        gemstoneId: stone.id,
        name: stone.name,
        unitVnd: price.amountVnd,
        priceVersionId: price.priceVersionId,
      };
      const differenceVnd = priceDifference(lines, missing, priced);
      return [
        {
          priced,
          shown: {
            gemstoneId: stone.id,
            sku: stone.sku,
            name: stone.name,
            gemstoneType: stone.gemstone_type,
            origin: stone.origin as GemstoneOrigin,
            shape: stone.shape,
            ...size,
            color: stone.color,
            glbAssetId: stone.glb_asset_id ?? undefined,
            differenceVnd,
            ringPriceVnd: part.ring_items.price_vnd + differenceVnd,
          },
        },
      ];
    })
    .sort((a, b) => Number(b.shown.differenceVnd - a.shown.differenceVnd));
}

/**
 * Only a Preset ring has stone rules. The stones of a Custom ring were approved by a Jeweler, so there
 * a stone of the same type is the closest thing to what was approved.
 */
async function stoneRule(
  client: V3Client,
  ring: RingPart['ring_items'],
  positionCode: string,
): Promise<StoneGroupRule | undefined> {
  if (readSnapshot(ring.design_snapshot).designType !== 'PRESET') {
    return undefined;
  }
  const blank = await client.ring_item_components.findFirst({
    where: { ring_item_id: ring.id, component_type: 'PRESET_BLANK' },
    select: { ring_variant_id: true },
  });
  if (!blank?.ring_variant_id) return undefined;
  const reader = new RingConfigurationReader(client);
  const { variant } = await reader.load(blank.ring_variant_id, []);
  return variant && Object.hasOwn(variant.stoneRules, positionCode)
    ? variant.stoneRules[positionCode]
    : undefined;
}

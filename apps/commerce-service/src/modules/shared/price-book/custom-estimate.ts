import type { ErrorReason } from '@app/common';
import type { EstimateWeightSource, PriceEstimateLine } from '@app/contracts';
import type {
  ConfiguredGemstone,
  ConfiguredVariant,
  RingSelection,
} from '../ring-configuration';
import type { PriceBook } from './price-book';
import { RingPriceLines } from './ring-price-lines';

/** A Custom ring as far as its estimate needs it. */
export interface CustomRing {
  /** Absent: a blank made by AI, or none yet. */
  readonly blank?: ConfiguredVariant;
  /** The chosen one, else the one of the blank. Absent: not chosen yet. */
  readonly material?: { readonly id: string; readonly name: string };
  /** The same for the size. */
  readonly ringSizeId?: string;
  readonly stones: RingSelection['stones'];
  readonly engravings: NonNullable<RingSelection['engravings']>;
  /** Those of `stones`. */
  readonly gemstones: ReadonlyMap<string, ConfiguredGemstone>;
}

/** Where the numbers that no Jeweler has checked come from. */
export interface EstimateBasis {
  readonly weightSource: EstimateWeightSource;
  /** Decimal text. */
  readonly weightG: string;
  /** The blank whose labor price counts, or an amount. */
  readonly labor: ConfiguredVariant | bigint;
}

export interface PricedCustomRing {
  readonly lines: readonly PriceEstimateLine[];
  /** Absent when a part has no price. */
  readonly totalVnd?: bigint;
  readonly missing: readonly ErrorReason[];
}

/**
 * The weight to start from (PRICING 7.1): the plain blank, because the stones of a Custom ring are
 * its own; else the blank as it is sold. `candidates` are the blanks on sale of the same template in
 * the chosen material and size, the lightest first.
 * The labor stays the one of the blank the customer started from.
 */
export function basisOfBlank(
  blank: ConfiguredVariant,
  chosen: { readonly materialId: string; readonly ringSizeId: string },
  candidates: readonly ConfiguredVariant[],
): EstimateBasis {
  const plainOnes = candidates.filter(({ usage }) => usage === 'CUSTOM');
  const plain =
    plainOnes.find(({ variantId }) => variantId === blank.variantId) ??
    plainOnes[0];
  if (plain) {
    return {
      weightSource: 'PLAIN_VARIANT',
      weightG: plain.standardWeightG,
      labor: blank,
    };
  }
  const isUnchanged =
    chosen.materialId === blank.materialId &&
    chosen.ringSizeId === blank.ringSizeId;
  const base = isUnchanged ? blank : (candidates[0] ?? blank);
  return {
    weightSource: 'BASE_VARIANT',
    weightG: base.standardWeightG,
    labor: blank,
  };
}

export function priceCustomRing(
  ring: CustomRing,
  { weightG, labor }: Pick<EstimateBasis, 'weightG' | 'labor'>,
  prices: PriceBook,
): PricedCustomRing {
  const price = new RingPriceLines(prices);
  if (ring.material) {
    price.material(ring.material, weightG, 'materialId');
  } else {
    price.missing.push({
      code: 'MATERIAL_MISSING',
      message: 'Bạn chưa chọn vật liệu',
      field: 'materialId',
    });
  }
  if (typeof labor === 'bigint') price.laborAmount(labor);
  else price.labor(labor);
  price.stones(ring.stones, ring.gemstones);
  price.engravings(ring.engravings);
  const { lines, missing, totalVnd } = price;
  return {
    lines,
    missing,
    ...(missing.length === 0 && { totalVnd }),
  };
}

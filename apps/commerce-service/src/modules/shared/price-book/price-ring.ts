import type { ErrorReason } from '@app/common';
import type { PriceEstimateLine } from '@app/contracts';
import type {
  ConfiguredGemstone,
  ConfiguredVariant,
  RingSelection,
} from '../ring-configuration';
import type { PriceBook } from './price-book';
import { RingPriceLines } from './ring-price-lines';

export interface PricedRing {
  readonly lines: PriceEstimateLine[];
  readonly totalVnd: bigint;
  /** The parts without a price in effect. When there is one, the total means nothing (PRI-17). */
  readonly missing: ErrorReason[];
}

/** Material, labor, stones and engravings of one valid Preset ring (PRI-18). */
export function priceRing(
  selection: RingSelection,
  variant: ConfiguredVariant,
  gemstones: ReadonlyMap<string, ConfiguredGemstone>,
  prices: PriceBook,
): PricedRing {
  const price = new RingPriceLines(prices);
  price.material(
    { id: variant.materialId, name: variant.materialName },
    variant.standardWeightG,
    'ringVariantId',
  );
  price.labor(variant);
  price.stones(selection.stones, gemstones);
  price.engravings(selection.engravings ?? []);
  return price;
}

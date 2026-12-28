import type { ErrorReason } from '@app/common';
import type { PricedEngravingType, PriceEstimateLine } from '@app/contracts';
import { materialAmount } from '../../../shared/price-book/material-amount';
import type {
  PriceBook,
  PriceInEffect,
} from '../../../shared/price-book/price-book';
import type {
  ConfiguredGemstone,
  ConfiguredVariant,
  RingSelection,
} from '../../../shared/ring-configuration';
import { ENGRAVING_NAMES } from '../../shared/engraving-names';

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
  const lines: PriceEstimateLine[] = [];
  const missing: ErrorReason[] = [];
  let totalVnd = 0n;
  const add = (
    price: PriceInEffect,
    subtotalVnd: bigint,
    line: Omit<
      PriceEstimateLine,
      'priceVersionId' | 'unitPriceVnd' | 'subtotalVnd'
    >,
  ) => {
    totalVnd += subtotalVnd;
    lines.push({
      ...line,
      priceVersionId: price.priceVersionId,
      unitPriceVnd: price.amountVnd.toString(),
      subtotalVnd: subtotalVnd.toString(),
    });
  };

  const material = prices.materialPerGram(variant.materialId);
  if (material) {
    add(material, materialAmount(variant.standardWeightG, material.amountVnd), {
      kind: 'MATERIAL',
      label: variant.materialName,
      quantity: Number(variant.standardWeightG),
      unit: 'GRAM',
    });
  } else {
    missing.push({
      code: 'MATERIAL_PRICE_MISSING',
      message: `Chưa có giá vật liệu ${variant.materialName}`,
      field: 'ringVariantId',
    });
  }

  const labor = prices.labor(variant.variantId, variant.templateId);
  if (labor) {
    add(labor, labor.amountVnd, {
      kind: 'LABOR',
      label: 'Công chế tác',
      quantity: 1,
    });
  } else {
    missing.push({
      code: 'LABOR_PRICE_MISSING',
      message: `Chưa có giá công của mẫu ${variant.templateName}`,
      field: 'ringVariantId',
    });
  }

  const stones = groupBy(selection.stones, ({ gemstoneId }) => gemstoneId);
  for (const [gemstoneId, group] of stones) {
    const label = gemstones.get(gemstoneId)?.name ?? '';
    const price = prices.gemstone(gemstoneId);
    if (!price) {
      missing.push({
        code: 'GEMSTONE_PRICE_MISSING',
        message: `Chưa có giá đá ${label}`,
        field: `stones[${group[0].index}].gemstoneId`,
      });
      continue;
    }
    const quantity = group.reduce((sum, { item }) => sum + item.quantity, 0);
    add(price, price.amountVnd * BigInt(quantity), {
      kind: 'GEMSTONE',
      label,
      quantity,
      gemstoneId,
      positionCodes: [...new Set(group.map(({ item }) => item.positionCode))],
    });
  }

  const engravings = groupBy(
    selection.engravings ?? [],
    ({ engravingType }) => engravingType,
  );
  for (const [engravingType, group] of engravings) {
    const label = ENGRAVING_NAMES[engravingType as PricedEngravingType];
    const price = prices.engraving(engravingType);
    if (!price) {
      missing.push({
        code: 'ENGRAVING_PRICE_MISSING',
        message: `Chưa có giá ${label.toLowerCase()}`,
        field: `engravings[${group[0].index}].engravingType`,
      });
      continue;
    }
    add(price, price.amountVnd * BigInt(group.length), {
      kind: 'ENGRAVING',
      label,
      quantity: group.length,
      engravingType,
    });
  }

  return { lines, totalVnd, missing };
}

function groupBy<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
): Map<string, { item: T; index: number }[]> {
  const groups = new Map<string, { item: T; index: number }[]>();
  items.forEach((item, index) => {
    const group = groups.get(keyOf(item)) ?? [];
    group.push({ item, index });
    groups.set(keyOf(item), group);
  });
  return groups;
}

import type { ErrorReason } from '@app/common';
import type { PricedEngravingType, PriceEstimateLine } from '@app/contracts';
import type { ConfiguredGemstone, RingSelection } from '../ring-configuration';
import { ENGRAVING_NAMES } from './engraving-names';
import { materialAmount } from './material-amount';
import type { PriceBook } from './price-book';

/**
 * Collects the parts of the price of one ring. A part without a price goes to `missing` and never
 * counts as 0 (PRI-17): with one of them, the total means nothing.
 */
export class RingPriceLines {
  readonly lines: PriceEstimateLine[] = [];
  readonly missing: ErrorReason[] = [];
  totalVnd = 0n;

  constructor(private readonly prices: PriceBook) {}

  material(
    material: { readonly id: string; readonly name: string },
    weightG: string,
    field: string,
  ): void {
    const price = this.prices.materialPerGram(material.id);
    if (!price) {
      this.missing.push({
        code: 'MATERIAL_PRICE_MISSING',
        message: `Chưa có giá vật liệu ${material.name}`,
        field,
      });
      return;
    }
    this.add(materialAmount(weightG, price.amountVnd), {
      kind: 'MATERIAL',
      label: material.name,
      priceVersionId: price.priceVersionId,
      quantity: Number(weightG),
      unit: 'GRAM',
      unitPriceVnd: price.amountVnd.toString(),
    });
  }

  labor(blank: {
    readonly variantId: string;
    readonly templateId: string;
    readonly templateName: string;
  }): void {
    const price = this.prices.labor(blank.variantId, blank.templateId);
    if (!price) {
      this.missing.push({
        code: 'LABOR_PRICE_MISSING',
        message: `Chưa có giá công của mẫu ${blank.templateName}`,
        field: 'ringVariantId',
      });
      return;
    }
    this.laborAmount(price.amountVnd, price.priceVersionId);
  }

  /** `priceVersionId`: absent when the amount is not in the price list. */
  laborAmount(amountVnd: bigint, priceVersionId?: string): void {
    this.add(amountVnd, {
      kind: 'LABOR',
      label: 'Công chế tác',
      priceVersionId,
      quantity: 1,
      unitPriceVnd: amountVnd.toString(),
    });
  }

  /** One line for each gemstone, whatever groups it is in. */
  stones(
    stones: RingSelection['stones'],
    gemstones: ReadonlyMap<string, ConfiguredGemstone>,
  ): void {
    const groups = groupBy(stones, ({ gemstoneId }) => gemstoneId);
    for (const [gemstoneId, group] of groups) {
      const label = gemstones.get(gemstoneId)?.name ?? '';
      const price = this.prices.gemstone(gemstoneId);
      if (!price) {
        this.missing.push({
          code: 'GEMSTONE_PRICE_MISSING',
          message: `Chưa có giá đá ${label}`,
          field: `stones[${group[0].index}].gemstoneId`,
        });
        continue;
      }
      const quantity = group.reduce((sum, { item }) => sum + item.quantity, 0);
      this.add(price.amountVnd * BigInt(quantity), {
        kind: 'GEMSTONE',
        label,
        priceVersionId: price.priceVersionId,
        quantity,
        unitPriceVnd: price.amountVnd.toString(),
        gemstoneId,
        positionCodes: [...new Set(group.map(({ item }) => item.positionCode))],
      });
    }
  }

  /** One line for each engraving type. */
  engravings(engravings: NonNullable<RingSelection['engravings']>): void {
    const groups = groupBy(engravings, ({ engravingType }) => engravingType);
    for (const [engravingType, group] of groups) {
      const label = ENGRAVING_NAMES[engravingType as PricedEngravingType];
      const price = this.prices.engraving(engravingType);
      if (!price) {
        this.missing.push({
          code: 'ENGRAVING_PRICE_MISSING',
          message: `Chưa có giá ${label.toLowerCase()}`,
          field: `engravings[${group[0].index}].engravingType`,
        });
        continue;
      }
      this.add(price.amountVnd * BigInt(group.length), {
        kind: 'ENGRAVING',
        label,
        priceVersionId: price.priceVersionId,
        quantity: group.length,
        unitPriceVnd: price.amountVnd.toString(),
        engravingType,
      });
    }
  }

  private add(
    subtotalVnd: bigint,
    line: Omit<PriceEstimateLine, 'subtotalVnd'>,
  ): void {
    this.totalVnd += subtotalVnd;
    this.lines.push({ ...line, subtotalVnd: subtotalVnd.toString() });
  }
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

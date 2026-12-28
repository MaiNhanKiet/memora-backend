import type {
  BlankToPrice,
  PriceBook,
} from '../../../shared/price-book/price-book';
import {
  gemstoneFits,
  type ConfiguredGemstone,
  type StoneGroupRule,
  type StoneRules,
} from '../../../shared/ring-configuration';
import type { AvailableStock } from '../../../shared/stock-levels/available-stock';

/** A Preset blank a customer can choose now. */
export interface OfferedBlank extends BlankToPrice {
  readonly sku: string;
  /** Template rules with the override merged in. */
  readonly stoneRules: StoneRules;
  readonly stoneAnchors: Readonly<Record<string, readonly string[]>>;
}

export type OfferedStone = Pick<
  ConfiguredGemstone,
  'gemstoneId' | 'gemstoneType' | 'shape' | 'lengthMm' | 'widthMm'
>;

/** Prices and stock of complete rings: one blank with a stone in every slot. */
export class RingOffers {
  /** Blanks without an override share the rule objects of their template. */
  private readonly fitting = new Map<StoneGroupRule, OfferedStone[]>();

  constructor(
    /** Active SKUs of an active type. */
    private readonly stones: readonly OfferedStone[],
    readonly prices: PriceBook,
    private readonly stock: AvailableStock,
  ) {}

  stonesFor(rule: StoneGroupRule): readonly OfferedStone[] {
    let found = this.fitting.get(rule);
    if (found === undefined) {
      found = this.stones.filter((stone) => gemstoneFits(rule, stone));
      this.fitting.set(rule, found);
    }
    return found;
  }

  /** The cheapest ring of these blanks. One without all its prices is skipped (PRI-17). */
  priceFrom(blanks: readonly OfferedBlank[]): bigint | null {
    return lowest(blanks.map((blank) => this.priceOf(blank)));
  }

  inStock(blanks: readonly OfferedBlank[]): boolean {
    return blanks.some(
      (blank) =>
        (this.stock.variants.get(blank.variantId) ?? 0) > 0 &&
        stoneSlots(blank).every(({ rule, slots }) =>
          this.stonesFor(rule).some(
            ({ gemstoneId }) =>
              (this.stock.gemstones.get(gemstoneId) ?? 0) >= slots,
          ),
        ),
    );
  }

  private priceOf(blank: OfferedBlank): bigint | null {
    let total = this.prices.blankPrice(blank);
    for (const { rule, slots } of stoneSlots(blank)) {
      const stone = lowest(
        this.stonesFor(rule).map(
          ({ gemstoneId }) =>
            this.prices.gemstone(gemstoneId)?.amountVnd ?? null,
        ),
      );
      if (total === null || stone === null) return null;
      total += stone * BigInt(slots);
    }
    return total;
  }
}

/** The groups that hold stones, with their number of slots: a Preset ring fills all of them. */
export function stoneSlots(
  blank: Pick<OfferedBlank, 'stoneRules' | 'stoneAnchors'>,
): { group: string; rule: StoneGroupRule; slots: number }[] {
  return Object.entries(blank.stoneRules).flatMap(([group, rule]) => {
    const slots = blank.stoneAnchors[group]?.length ?? 0;
    return slots > 0 ? [{ group, rule, slots }] : [];
  });
}

function lowest(amounts: readonly (bigint | null)[]): bigint | null {
  return amounts.reduce<bigint | null>(
    (low, amount) =>
      amount !== null && (low === null || amount < low) ? amount : low,
    null,
  );
}

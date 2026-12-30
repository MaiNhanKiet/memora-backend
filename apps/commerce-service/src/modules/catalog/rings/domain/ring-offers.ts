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

/** Codes of gemstone types: at least one stone of the ring has one of them. Empty: any ring. */
export type AskedStones = ReadonlySet<string>;
const ANY_STONE: AskedStones = new Set();

type Filling = readonly {
  readonly stones: readonly OfferedStone[];
  readonly slots: number;
}[];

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

  /**
   * The cheapest ring of these blanks, with a stone of an asked type when there is one. A ring
   * without all its prices is skipped (PRI-17).
   */
  priceFrom(
    blanks: readonly OfferedBlank[],
    asked: AskedStones = ANY_STONE,
  ): bigint | null {
    return lowest(blanks.map((blank) => this.priceOf(blank, asked)));
  }

  inStock(
    blanks: readonly OfferedBlank[],
    asked: AskedStones = ANY_STONE,
  ): boolean {
    return blanks.some(
      (blank) =>
        (this.stock.variants.get(blank.variantId) ?? 0) > 0 &&
        this.fillings(blank, asked).some((filling) =>
          filling.every(({ stones, slots }) =>
            stones.some(
              ({ gemstoneId }) =>
                (this.stock.gemstones.get(gemstoneId) ?? 0) >= slots,
            ),
          ),
        ),
    );
  }

  private priceOf(blank: OfferedBlank, asked: AskedStones): bigint | null {
    const bare = this.prices.blankPrice(blank);
    if (bare === null) return null;
    return lowest(
      this.fillings(blank, asked).map((filling) => {
        let total = bare;
        for (const { stones, slots } of filling) {
          const stone = lowest(
            stones.map(
              ({ gemstoneId }) =>
                this.prices.gemstone(gemstoneId)?.amountVnd ?? null,
            ),
          );
          if (stone === null) return null;
          total += stone * BigInt(slots);
        }
        return total;
      }),
    );
  }

  /** The ways to fill the slots: any stone, or in turn each group with a stone of an asked type. */
  private fillings(blank: OfferedBlank, asked: AskedStones): Filling[] {
    const groups = stoneSlots(blank).map(({ rule, slots }) => ({
      stones: this.stonesFor(rule),
      slots,
    }));
    if (asked.size === 0) return [groups];
    return groups.map((_, chosen) =>
      groups.map(({ stones, slots }, index) => ({
        stones:
          index === chosen
            ? stones.filter(({ gemstoneType }) => asked.has(gemstoneType))
            : stones,
        slots,
      })),
    );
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

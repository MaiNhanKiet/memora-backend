import type { EngravingType } from '../../../shared/ring-configuration';
import {
  stoneSlots,
  type AskedStones,
  type OfferedBlank,
  type RingOffers,
} from './ring-offers';

/** A published ring with the Preset blanks a customer may choose. */
export interface PublishedRing {
  readonly templateId: string;
  readonly code: string;
  readonly name: string;
  readonly blanks: readonly (OfferedBlank & {
    readonly material: { readonly code: string; readonly name: string };
    readonly engravingTypes: readonly EngravingType[];
  })[];
}

/** What the customer asked for. Empty: anything. */
export interface RingWish {
  readonly budgetMaxVnd?: bigint;
  /** Families or codes of materials, in capitals. */
  readonly materials: ReadonlySet<string>;
  readonly gemstoneTypes: AskedStones;
  /** The ring gets one engraving of this type, and its fee is in the price. */
  readonly engravingType?: EngravingType;
}

export const ANY_RING: RingWish = {
  materials: new Set(),
  gemstoneTypes: new Set(),
};

export interface AdvisedRing {
  readonly ring: PublishedRing;
  readonly inStock: boolean;
  /** One per material, the cheapest first. At least one. */
  readonly materials: readonly {
    readonly variantId: string;
    readonly code: string;
    readonly name: string;
    readonly family: string;
    readonly priceFromVnd: bigint;
  }[];
  readonly gemstoneTypes: readonly string[];
  readonly engravingTypes: readonly EngravingType[];
}

/**
 * The word a customer uses for a metal, from the code of the material: `GOLD_18K_WHITE` is GOLD,
 * `SILVER_925` is SILVER. V3 has no field for it. Of a code that does not start with the metal
 * the family is its first part, so only its full code finds it.
 */
export function materialFamily(code: string): string {
  return code.toUpperCase().split(/[_-]/, 1)[0];
}

/**
 * The ring as the wish wants it, or `null` when it cannot be. A blank without all its prices is
 * skipped (PRI-17). Stock does not hide a ring: `inStock` says it. With a budget it only counts
 * what is in stock for that money.
 */
export function adviseRing(
  ring: PublishedRing,
  offers: RingOffers,
  wish: RingWish = ANY_RING,
): AdvisedRing | null {
  const { budgetMaxVnd, gemstoneTypes, engravingType } = wish;
  const fee =
    engravingType === undefined
      ? 0n
      : offers.prices.engraving(engravingType)?.amountVnd;
  if (fee === undefined) return null;

  const choices = ring.blanks
    .filter(
      ({ material, engravingTypes }) =>
        (wish.materials.size === 0 ||
          wish.materials.has(material.code.toUpperCase()) ||
          wish.materials.has(materialFamily(material.code))) &&
        (engravingType === undefined || engravingTypes.includes(engravingType)),
    )
    .flatMap((blank) => {
      const price = offers.priceFrom([blank], gemstoneTypes);
      return price === null ? [] : [{ blank, priceVnd: price + fee }];
    })
    .filter(
      ({ priceVnd }) => budgetMaxVnd === undefined || priceVnd <= budgetMaxVnd,
    )
    .sort((a, b) => compare(a.priceVnd, b.priceVnd));
  if (choices.length === 0) return null;

  const blanks = choices.map(({ blank }) => blank);
  const materials = new Map<string, AdvisedRing['materials'][number]>();
  for (const { blank, priceVnd } of choices) {
    const { code, name } = blank.material;
    if (materials.has(code)) continue;
    materials.set(code, {
      variantId: blank.variantId,
      code,
      name,
      family: materialFamily(code),
      priceFromVnd: priceVnd,
    });
  }
  return {
    ring,
    inStock: offers.inStock(blanks, gemstoneTypes),
    materials: [...materials.values()],
    gemstoneTypes: [
      ...new Set(
        blanks.flatMap((blank) =>
          stoneSlots(blank).flatMap(({ rule }) =>
            offers
              .stonesFor(rule)
              .filter(
                ({ gemstoneId }) => offers.prices.gemstone(gemstoneId) !== null,
              )
              .map(({ gemstoneType }) => gemstoneType),
          ),
        ),
      ),
    ].sort(),
    engravingTypes: [
      ...new Set(blanks.flatMap(({ engravingTypes }) => engravingTypes)),
    ].filter((type) => offers.prices.engraving(type) !== null),
  };
}

/** The cheapest first, and the code decides between equals. */
export function byPrice(a: AdvisedRing, b: AdvisedRing): number {
  return (
    compare(a.materials[0].priceFromVnd, b.materials[0].priceFromVnd) ||
    compare(a.ring.code, b.ring.code)
  );
}

function compare<T extends bigint | string>(a: T, b: T): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Customer stock check (cart-stock-check plan, S1–S6): sellable units per ring blank
 * variant and per ordinary (non-certified) gemstone option. Certified stones keep their
 * own availability check.
 */
export interface SellableStock {
  readonly variants: ReadonlyMap<string, number>;
  readonly gemstoneOptions: ReadonlyMap<string, number>;
}

/** What one ring needs: one blank of its variant plus one unit per ordinary stone. */
export interface RingStockNeed {
  readonly templateVariantId: string;
  readonly ordinaryGemstoneOptionIds: readonly string[];
}

export const OUT_OF_STOCK = 'OUT_OF_STOCK';

export function stockQueryIds(needs: readonly RingStockNeed[]): {
  variantIds: string[];
  gemstoneOptionIds: string[];
} {
  return {
    variantIds: [
      ...new Set(needs.map((need) => need.templateVariantId.toLowerCase())),
    ],
    gemstoneOptionIds: [
      ...new Set(
        needs.flatMap((need) =>
          need.ordinaryGemstoneOptionIds.map((id) => id.toLowerCase()),
        ),
      ),
    ],
  };
}

/**
 * Walks the rings in order and deducts what each one needs; a ring that cannot be fully
 * covered is reported and deducts nothing, so later rings are judged on what is left.
 */
export function coverRingNeeds(
  stock: SellableStock,
  needs: readonly RingStockNeed[],
): boolean[] {
  const variants = new Map(stock.variants);
  const options = new Map(stock.gemstoneOptions);
  return needs.map((need) => {
    const variantId = need.templateVariantId.toLowerCase();
    const stones = new Map<string, number>();
    for (const id of need.ordinaryGemstoneOptionIds) {
      const key = id.toLowerCase();
      stones.set(key, (stones.get(key) ?? 0) + 1);
    }
    const covered =
      (variants.get(variantId) ?? 0) >= 1 &&
      [...stones].every(([id, count]) => (options.get(id) ?? 0) >= count);
    if (!covered) return false;
    variants.set(variantId, (variants.get(variantId) ?? 0) - 1);
    for (const [id, count] of stones)
      options.set(id, (options.get(id) ?? 0) - count);
    return true;
  });
}

/** What is missing for one ring against the given stock, or undefined when covered. */
export function ringShortage(
  stock: SellableStock,
  need: RingStockNeed,
): { templateVariantId?: string; gemstoneOptionIds: string[] } | undefined {
  const variantId = need.templateVariantId.toLowerCase();
  const stones = new Map<string, number>();
  for (const id of need.ordinaryGemstoneOptionIds) {
    const key = id.toLowerCase();
    stones.set(key, (stones.get(key) ?? 0) + 1);
  }
  const blankMissing = (stock.variants.get(variantId) ?? 0) < 1;
  const gemstoneOptionIds = [...stones]
    .filter(([id, count]) => (stock.gemstoneOptions.get(id) ?? 0) < count)
    .map(([id]) => id);
  if (!blankMissing && !gemstoneOptionIds.length) return undefined;
  return {
    ...(blankMissing && { templateVariantId: variantId }),
    gemstoneOptionIds,
  };
}

export type RingShortage = NonNullable<ReturnType<typeof ringShortage>>;

/**
 * Cumulative version of `ringShortage` (same walk as `coverRingNeeds`): each covered ring
 * deducts its need before the next one is judged.
 */
export function ringShortages(
  stock: SellableStock,
  needs: readonly RingStockNeed[],
): (RingShortage | undefined)[] {
  const remaining = {
    variants: new Map(stock.variants),
    gemstoneOptions: new Map(stock.gemstoneOptions),
  };
  return needs.map((need) => {
    const shortage = ringShortage(remaining, need);
    if (shortage) return shortage;
    const variantId = need.templateVariantId.toLowerCase();
    remaining.variants.set(
      variantId,
      (remaining.variants.get(variantId) ?? 0) - 1,
    );
    for (const id of need.ordinaryGemstoneOptionIds) {
      const key = id.toLowerCase();
      remaining.gemstoneOptions.set(
        key,
        (remaining.gemstoneOptions.get(key) ?? 0) - 1,
      );
    }
    return undefined;
  });
}

/** `OUT_OF_STOCK:<json>` message used by the customer cart and order flows. */
export function outOfStockMessage(shortage: RingShortage): string {
  return `${OUT_OF_STOCK}:${JSON.stringify(shortage)}`;
}

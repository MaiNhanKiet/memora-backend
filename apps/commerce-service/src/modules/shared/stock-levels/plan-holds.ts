/** What a part of a ring still needs of one SKU, a ring variant id or a gemstone id. */
export interface PartNeed {
  readonly componentId: string;
  readonly skuId: string;
  readonly quantity: number;
  /** A lot of this SKU that must not be used. */
  readonly exceptLotId?: string;
}

export interface OpenLot {
  readonly lotId: string;
  readonly skuId: string;
  readonly available: number;
}

export interface Hold {
  readonly componentId: string;
  readonly lotId: string;
  readonly quantity: number;
}

/**
 * Per ring everything it needs or nothing (INV-09), the first ring first. `lots`: the one to use
 * first is first (INV-10); a part may take from several.
 */
export function planHolds(
  rings: readonly (readonly PartNeed[])[],
  lots: readonly OpenLot[],
): Hold[] {
  const left = new Map(lots.map(({ lotId, available }) => [lotId, available]));
  return rings.flatMap((parts) => {
    const holds: Hold[] = [];
    for (const { componentId, skuId, quantity, exceptLotId } of parts) {
      let missing = quantity;
      for (const lot of lots) {
        if (lot.skuId !== skuId || missing === 0) continue;
        if (lot.lotId === exceptLotId) continue;
        const taken = Math.min(missing, left.get(lot.lotId) ?? 0);
        if (taken === 0) continue;
        holds.push({ componentId, lotId: lot.lotId, quantity: taken });
        left.set(lot.lotId, (left.get(lot.lotId) ?? 0) - taken);
        missing -= taken;
      }
      if (missing === 0) continue;
      // Not enough: what this ring took goes back.
      for (const hold of holds) {
        left.set(hold.lotId, (left.get(hold.lotId) ?? 0) + hold.quantity);
      }
      return [];
    }
    return holds;
  });
}

/**
 * How many pieces have to be bought for each part of the rings that get nothing, by component id.
 * Each ring keeps a claim on what is there for it, the first ring first, so the numbers of one SKU add
 * up to what is missing of it. A part that only waits for the others of its ring is not in it.
 */
export function shortParts(
  rings: readonly (readonly PartNeed[])[],
  lots: readonly OpenLot[],
  holds: readonly Hold[],
): Map<string, number> {
  const left = new Map<string, number>();
  const held = new Set(holds.map(({ componentId }) => componentId));
  for (const { lotId, skuId, available } of lots) {
    const taken = holds.reduce(
      (sum, hold) => (hold.lotId === lotId ? sum + hold.quantity : sum),
      0,
    );
    left.set(skuId, (left.get(skuId) ?? 0) + available - taken);
  }
  const short = new Map<string, number>();
  for (const { componentId, skuId, quantity } of rings.flat()) {
    if (held.has(componentId)) continue;
    const claimed = Math.min(quantity, left.get(skuId) ?? 0);
    left.set(skuId, (left.get(skuId) ?? 0) - claimed);
    if (claimed < quantity) short.set(componentId, quantity - claimed);
  }
  return short;
}

/** What a part of a ring still needs of one SKU, a ring variant id or a gemstone id. */
export interface PartNeed {
  readonly componentId: string;
  readonly skuId: string;
  readonly quantity: number;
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
    for (const { componentId, skuId, quantity } of parts) {
      let missing = quantity;
      for (const lot of lots) {
        if (lot.skuId !== skuId || missing === 0) continue;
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

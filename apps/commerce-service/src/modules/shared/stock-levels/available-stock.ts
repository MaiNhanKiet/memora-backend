import type { V3Client } from '../v3-client';

export interface AvailableStock {
  /** By ring variant id. An id that is missing has nothing available. */
  variants: ReadonlyMap<string, number>;
  /** By gemstone id. */
  gemstones: ReadonlyMap<string, number>;
}

/** On hand minus reserved, summed over the ACTIVE lots of each SKU. */
export async function availableStock(
  client: V3Client,
  query: { variantIds?: readonly string[]; gemstoneIds?: readonly string[] },
): Promise<AvailableStock> {
  const variants = new Map<string, number>();
  const gemstones = new Map<string, number>();
  const variantIds = [...new Set(query.variantIds ?? [])];
  const gemstoneIds = [...new Set(query.gemstoneIds ?? [])];
  if (variantIds.length === 0 && gemstoneIds.length === 0) {
    return { variants, gemstones };
  }
  const lots = await client.stock_lots.groupBy({
    by: ['ring_variant_id', 'gemstone_id'],
    where: {
      status: 'ACTIVE',
      OR: [
        { ring_variant_id: { in: variantIds } },
        { gemstone_id: { in: gemstoneIds } },
      ],
    },
    _sum: { quantity_on_hand: true, quantity_reserved: true },
  });
  for (const lot of lots) {
    const available =
      (lot._sum.quantity_on_hand ?? 0) - (lot._sum.quantity_reserved ?? 0);
    if (lot.ring_variant_id) variants.set(lot.ring_variant_id, available);
    if (lot.gemstone_id) gemstones.set(lot.gemstone_id, available);
  }
  return { variants, gemstones };
}

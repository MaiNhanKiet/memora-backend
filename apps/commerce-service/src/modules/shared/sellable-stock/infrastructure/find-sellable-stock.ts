import type { Prisma } from '../../../../../generated/prisma/client';
import type { SellableStock } from '../domain/sellable-stock';

/** Orders whose rings no longer need stock from the customer check. */
const CLOSED_ORDER_STATUSES = ['CANCELLED', 'EXPIRED', 'COMPLETED'];
/** A ring with one of these stock-lot allocations is already counted in quantity_reserved/on_hand. */
const COUNTED_ALLOCATION_STATUSES = [
  'HOLD',
  'RESERVED',
  'ALLOCATED',
  'CONSUMED',
];

export interface SellableStockOptions {
  /** Count only the demand of orders in these statuses (default: every open order). */
  readonly demandOrderStatuses?: readonly string[];
  /** Ignore the demand of this order (the one being checked). */
  readonly excludeOrderId?: string;
}

/**
 * Sellable = ACTIVE lots (on_hand − reserved) − demand of open orders whose ring has no
 * stock-lot allocation yet (cart-stock-check S3). Items without any ACTIVE lot are 0 (S5).
 * Pass the transaction client to read inside CreateOrder.
 */
export async function findSellableStock(
  db: Prisma.TransactionClient,
  input: {
    variantIds: readonly string[];
    gemstoneOptionIds: readonly string[];
  },
  options: SellableStockOptions = {},
): Promise<SellableStock> {
  const variantIds = [
    ...new Set(input.variantIds.map((id) => id.toLowerCase())),
  ];
  const optionIds = [
    ...new Set(input.gemstoneOptionIds.map((id) => id.toLowerCase())),
  ];
  const variants = new Map<string, number>(variantIds.map((id) => [id, 0]));
  const gemstoneOptions = new Map<string, number>(
    optionIds.map((id) => [id, 0]),
  );
  if (!variantIds.length && !optionIds.length)
    return { variants, gemstoneOptions };

  const [lots, rings] = await Promise.all([
    db.stock_lots.findMany({
      where: {
        status: 'ACTIVE',
        OR: [
          { stock_type: 'RING_BLANK', template_variant_id: { in: variantIds } },
          { stock_type: 'GEMSTONE', gemstone_option_id: { in: optionIds } },
        ],
      },
      select: {
        template_variant_id: true,
        gemstone_option_id: true,
        quantity_on_hand: true,
        quantity_reserved: true,
      },
    }),
    db.ring_items.findMany({
      where: {
        orders: {
          status: options.demandOrderStatuses
            ? { in: [...options.demandOrderStatuses] }
            : { notIn: CLOSED_ORDER_STATUSES },
          ...(options.excludeOrderId && {
            id: { not: options.excludeOrderId },
          }),
        },
        allocations: {
          none: {
            stock_lot_id: { not: null },
            status: { in: COUNTED_ALLOCATION_STATUSES },
          },
        },
        ring_item_versions_ring_items_current_version_idToring_item_versions: {
          OR: [
            { template_variant_id: { in: variantIds } },
            {
              ring_item_version_gemstones: {
                some: {
                  certified_gemstone_id: null,
                  gemstone_option_id: { in: optionIds },
                },
              },
            },
          ],
        },
      },
      select: {
        ring_item_versions_ring_items_current_version_idToring_item_versions: {
          select: {
            template_variant_id: true,
            ring_item_version_gemstones: {
              where: { certified_gemstone_id: null },
              select: { gemstone_option_id: true },
            },
          },
        },
      },
    }),
  ]);

  for (const lot of lots) {
    const free = Math.max(lot.quantity_on_hand - lot.quantity_reserved, 0);
    if (lot.template_variant_id && variants.has(lot.template_variant_id))
      variants.set(
        lot.template_variant_id,
        (variants.get(lot.template_variant_id) ?? 0) + free,
      );
    if (lot.gemstone_option_id && gemstoneOptions.has(lot.gemstone_option_id))
      gemstoneOptions.set(
        lot.gemstone_option_id,
        (gemstoneOptions.get(lot.gemstone_option_id) ?? 0) + free,
      );
  }
  for (const ring of rings) {
    const version =
      ring.ring_item_versions_ring_items_current_version_idToring_item_versions;
    if (!version) continue;
    if (variants.has(version.template_variant_id))
      variants.set(
        version.template_variant_id,
        (variants.get(version.template_variant_id) ?? 0) - 1,
      );
    for (const stone of version.ring_item_version_gemstones)
      if (gemstoneOptions.has(stone.gemstone_option_id))
        gemstoneOptions.set(
          stone.gemstone_option_id,
          (gemstoneOptions.get(stone.gemstone_option_id) ?? 0) - 1,
        );
  }
  for (const [id, value] of variants) variants.set(id, Math.max(value, 0));
  for (const [id, value] of gemstoneOptions)
    gemstoneOptions.set(id, Math.max(value, 0));
  return { variants, gemstoneOptions };
}

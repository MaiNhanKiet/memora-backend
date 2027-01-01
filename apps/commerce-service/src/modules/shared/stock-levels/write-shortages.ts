import type { Prisma } from '../../../../generated/prisma/client';
import { exchangesInWork } from '../claims/exchange-in-work';
import { PART_NAMES, partName } from './part-name';

/** An order with parts that just turned out to be missing. */
export interface ShortOrder {
  /**
   * The ring is made again for this claim, and its order is over long ago: the customer decides nothing about
   * the part and is not told.
   */
  readonly exchange?: { readonly claimId: string; readonly claimCode: string };
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
  /** One of the new rows. It is new too, so it names this event. */
  readonly shortageId: string;
  /** Nothing of the order was missing before. */
  readonly isFirst: boolean;
  /** Of one name together. */
  readonly parts: readonly {
    readonly name: string;
    readonly quantity: number;
  }[];
}

/**
 * Makes the open rows of `material_shortages` say what is missing now, by component id. What is not
 * missing any more is closed: it is held, its order is over, or it only waits for the rest of its ring.
 */
export async function writeShortages(
  tx: Prisma.TransactionClient,
  missing: ReadonlyMap<string, number>,
  now: Date,
): Promise<ShortOrder[]> {
  const open = await tx.material_shortages.findMany({
    where: { closed_at: null },
    include: {
      ring_item_components: {
        select: { ring_items: { select: { order_id: true } } },
      },
    },
  });
  await tx.material_shortages.updateMany({
    where: {
      id: {
        in: open
          .filter((row) => !missing.has(row.ring_item_component_id))
          .map(({ id }) => id),
      },
    },
    data: { closed_at: now, updated_at: now },
  });
  for (const row of open) {
    const quantity = missing.get(row.ring_item_component_id);
    if (quantity === undefined || quantity === row.missing_quantity) continue;
    await tx.material_shortages.update({
      where: { id: row.id },
      data: { missing_quantity: quantity, updated_at: now },
    });
  }
  const known = new Set(open.map((row) => row.ring_item_component_id));
  const opened = await tx.material_shortages.createManyAndReturn({
    data: [...missing]
      .filter(([componentId]) => !known.has(componentId))
      .map(([componentId, quantity]) => ({
        ring_item_component_id: componentId,
        missing_quantity: quantity,
        created_at: now,
        updated_at: now,
      })),
    include: {
      ring_item_components: {
        include: { ...PART_NAMES, ring_items: { include: { orders: true } } },
      },
    },
  });
  const exchanges = await exchangesInWork(
    tx,
    opened.flatMap(({ ring_item_components: { ring_items: ring } }) =>
      ring.orders.status === 'COMPLETED' ? ring.id : [],
    ),
  );
  const orders = new Map<string, ShortOrder>();
  for (const { id, missing_quantity, ring_item_components: part } of opened) {
    const { orders: order } = part.ring_items;
    const exchange = exchanges.get(part.ring_item_id);
    // The claim says that it waits for a part, and tells the Manager once.
    if (exchange && !exchange.isStarted) continue;
    const { name } = partName(part);
    const before = orders.get(order.id);
    const others = before?.parts.filter((item) => item.name !== name) ?? [];
    const same = before?.parts.find((item) => item.name === name);
    orders.set(order.id, {
      ...(exchange && {
        exchange: {
          claimId: exchange.claimId,
          claimCode: exchange.claimCode,
        },
      }),
      orderId: order.id,
      orderCode: order.order_code,
      customerId: order.customer_id,
      shortageId: before?.shortageId ?? id,
      isFirst:
        !exchange &&
        !open.some(
          (row) => row.ring_item_components.ring_items.order_id === order.id,
        ),
      parts: [
        ...others,
        { name, quantity: (same?.quantity ?? 0) + missing_quantity },
      ],
    });
  }
  return [...orders.values()];
}

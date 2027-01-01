import { STAFF_DELIVERY_REASONS } from '@app/contracts';
import type {
  deliveries,
  delivery_trips,
  orders,
  Prisma,
} from '../../../../../generated/prisma/client';
import type { DeliveredOrder } from '../../../shared/deliveries/delivery-notices';
import { lockDeliveryPlan } from '../../../shared/deliveries/lock-delivery-plan';
import { lockOrder } from '../../../shared/orders/lock-order';
import { Refusal } from '../../../shared/refusal';
import type { V3Client } from '../../../shared/v3-client';
import type { Arrival, ToldTime } from '../../shared/domain/told-times';
import { takeTimesToTell } from '../../shared/infrastructure/told-times';
import { VISIBLE_STATES } from '../domain/own-trip';

export type StopRow = deliveries & { readonly orders: orders };

export interface OwnStopRow {
  readonly stop: StopRow;
  readonly trip: delivery_trips;
}

/** 404 for a stop of somebody else, and of a trip nobody was told of. */
export async function requireOwnStop(
  db: V3Client,
  deliveryId: string,
  shipperUserId: string,
): Promise<OwnStopRow> {
  const row = await db.deliveries.findFirst({
    where: {
      id: deliveryId,
      delivery_trips: {
        shipper_user_id: shipperUserId,
        status: { in: VISIBLE_STATES },
      },
    },
    include: { orders: true, delivery_trips: true },
  });
  if (!row?.delivery_trips) {
    throw new Refusal(STAFF_DELIVERY_REASONS.NOT_FOUND);
  }
  const { delivery_trips: trip, ...stop } = row;
  return { stop, trip };
}

/** With its order, the payments and the plan locked: nothing of it changes until the end. */
export async function lockOwnStop(
  tx: Prisma.TransactionClient,
  deliveryId: string,
  shipperUserId: string,
): Promise<OwnStopRow> {
  const { stop } = await requireOwnStop(tx, deliveryId, shipperUserId);
  await lockOrder(tx, stop.order_id);
  await lockDeliveryPlan(tx);
  return requireOwnStop(tx, deliveryId, shipperUserId);
}

export function isOnTheWay({ stop, trip }: OwnStopRow): boolean {
  return trip.status === 'IN_PROGRESS' && stop.status === 'OUT_FOR_DELIVERY';
}

export function orderOf({ orders: order }: StopRow): DeliveredOrder {
  return {
    orderId: order.id,
    orderCode: order.order_code,
    customerId: order.customer_id,
  };
}

/** A stop of a published trip always has a time. */
export function arrivalOf(
  stop: StopRow,
  arrivesAt = stop.estimated_arrival_at!,
): Arrival {
  return { ...orderOf(stop), deliveryId: stop.id, arrivesAt };
}

/** They all come this much later. Gives the customers who have to hear of it. */
export async function moveArrivals(
  tx: Prisma.TransactionClient,
  stops: readonly StopRow[],
  byMs: number,
  { now, actorUserId }: { readonly now: Date; readonly actorUserId: string },
): Promise<ToldTime[]> {
  const arrivals = stops.map((stop) =>
    arrivalOf(stop, new Date(stop.estimated_arrival_at!.getTime() + byMs)),
  );
  for (const { deliveryId, arrivesAt } of arrivals) {
    await tx.deliveries.update({
      where: { id: deliveryId },
      data: { estimated_arrival_at: arrivesAt, updated_at: now },
    });
  }
  return takeTimesToTell(tx, arrivals, actorUserId);
}

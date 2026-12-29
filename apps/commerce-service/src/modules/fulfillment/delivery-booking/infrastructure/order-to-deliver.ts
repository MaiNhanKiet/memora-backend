import type { DeliveryShift, DeliveryState } from '@app/contracts';
import type {
  deliveries,
  orders,
  payments,
  Prisma,
} from '../../../../../generated/prisma/client';
import { dayOf } from '../../../shared/deliveries/delivery-days';
import { remainingOf } from '../../../shared/orders/remaining';
import type { KnownRoads } from '../../../shared/roads/driving-times';
import type { DayStop } from '../../shared/domain/plan-day';
import { planStops } from '../../shared/domain/plan-stops';
import {
  readPoint,
  readStops,
} from '../../shared/infrastructure/delivery-stops';
import { readSchedules } from '../../shared/infrastructure/work-schedules';
import type { OrderToDeliver, StoredDelivery } from '../domain/delivery-choice';

export async function readOrder(
  db: Prisma.TransactionClient,
  order: orders,
  rows: readonly payments[],
): Promise<OrderToDeliver> {
  const isDelivered = order.fulfillment_method === 'DELIVERY';
  const deliveries = await db.deliveries.findMany({
    where: { order_id: order.id, status: { not: 'CANCELLED' } },
  });
  return {
    id: order.id,
    code: order.order_code,
    customerId: order.customer_id,
    isOpen: isDelivered && order.status === 'READY_FOR_FULFILLMENT',
    point: isDelivered ? readPoint(order.delivery_address) : undefined,
    isPaidInFull: (await remainingOf(db, { order, payments: rows })) <= 0n,
    hasOpenQr: rows.some(
      (row) => row.payment_type === 'BALANCE' && row.status === 'PENDING',
    ),
    deliveries: deliveries.map(toStored),
  };
}

export function toStored(row: deliveries): StoredDelivery {
  return {
    id: row.id,
    date: dayOf(row.delivery_date),
    shift: row.shift as DeliveryShift,
    status: row.status as DeliveryState,
    holdExpiresAt: row.hold_expires_at ?? undefined,
    isOnTrip: row.trip_id !== null,
    isCustomerFault: row.fault_party === 'CUSTOMER',
    isBackInStore: row.returned_at !== null,
  };
}

/**
 * Whether the day still has room for one more stop, next to everything that has a place already. The plan
 * is locked. Undefined: a way is needed that `roads` does not know.
 */
export async function fitsIn(
  tx: Prisma.TransactionClient,
  {
    stop,
    date,
    stopMinutes,
    shipperUserIds,
    roads,
  }: {
    readonly stop: DayStop;
    readonly date: string;
    readonly stopMinutes: number;
    readonly shipperUserIds: readonly string[];
    readonly roads: KnownRoads;
  },
): Promise<boolean | undefined> {
  const others = await readStops(tx, {
    from: date,
    to: date,
    exceptOrderId: stop.orderId,
  });
  const stops: DayStop[] = [...others, stop];
  if (!roads.covers(stops.map(({ point }) => point))) return undefined;
  const schedules = await readSchedules(tx, shipperUserIds, date);
  const basis = { schedules, shipperUserIds, stopMinutes, roads };
  return !planStops(date, stops, basis).unplaced.length;
}

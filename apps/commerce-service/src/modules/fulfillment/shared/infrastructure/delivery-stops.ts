import type { DeliveryShift, TripState } from '@app/contracts';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import type { RoadPoint } from '../../../shared/roads/road-point';
import type { V3Client } from '../../../shared/v3-client';
import type { DayStop } from '../domain/plan-day';

export interface BookedStop extends DayStop {
  readonly deliveryId: string;
  readonly orderCode: string;
  readonly address: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
}

/** Nothing is planned again for them. `readSchedules` tells who drives them. */
export const FIXED_TRIP_STATES: TripState[] = [
  'PUBLISHED',
  'IN_PROGRESS',
  'CLOSED',
];

/**
 * What has a place on these days: every hold, also one past its end, and every booking that is not on a
 * fixed trip.
 */
export async function readStops(
  db: V3Client,
  {
    from,
    to,
    exceptOrderId,
    statuses = ['HOLD', 'BOOKED'],
  }: {
    from: string;
    to?: string;
    exceptOrderId?: string;
    statuses?: ('HOLD' | 'BOOKED')[];
  },
): Promise<BookedStop[]> {
  const rows = await db.deliveries.findMany({
    where: {
      status: { in: statuses },
      delivery_date: { gte: toDateColumn(from), lte: to && toDateColumn(to) },
      order_id: exceptOrderId && { not: exceptOrderId },
      OR: [
        { trip_id: null },
        { delivery_trips: { status: { notIn: FIXED_TRIP_STATES } } },
      ],
    },
    select: {
      id: true,
      order_id: true,
      delivery_date: true,
      shift: true,
      orders: { select: { order_code: true, delivery_address: true } },
    },
  });
  return rows.map((row) => ({
    deliveryId: row.id,
    orderId: row.order_id,
    orderCode: row.orders.order_code,
    address: readAddress(row.orders.delivery_address).address,
    date: dayOf(row.delivery_date),
    shift: row.shift as DeliveryShift,
    point: readPoint(row.orders.delivery_address),
  }));
}

/** Of `orders.delivery_address`, which every order with DELIVERY has. */
export function readPoint(address: unknown): RoadPoint {
  const { lat, lng } = address as RoadPoint;
  return { lat, lng };
}

export function readAddress(value: unknown): {
  readonly address: string;
  readonly addressNote?: string;
} {
  const { address, note } = value as { address: string; note?: string };
  return { address, addressNote: note };
}

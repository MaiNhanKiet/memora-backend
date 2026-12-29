import type { DeliveryShift } from '@app/contracts';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import type { RoadPoint } from '../../../shared/roads/road-point';
import type { V3Client } from '../../../shared/v3-client';
import type { DayStop } from '../domain/plan-day';

export interface BookedStop extends DayStop {
  readonly orderCode: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
}

/**
 * What has a place on these days: every hold, also one past its end, and every booking.
 *
 * 7b: a booking that is on a trip already is not planned again, and neither is what is out for delivery
 * or failed on that day. They and the shippers of those trips are left out here and in `shippersOn`.
 */
export async function readStops(
  db: V3Client,
  {
    from,
    to,
    exceptOrderId,
  }: { from: string; to?: string; exceptOrderId?: string },
): Promise<BookedStop[]> {
  const rows = await db.deliveries.findMany({
    where: {
      status: { in: ['HOLD', 'BOOKED'] },
      delivery_date: { gte: toDateColumn(from), lte: to && toDateColumn(to) },
      order_id: exceptOrderId && { not: exceptOrderId },
    },
    select: {
      order_id: true,
      delivery_date: true,
      shift: true,
      orders: { select: { order_code: true, delivery_address: true } },
    },
  });
  return rows.map((row) => ({
    orderId: row.order_id,
    orderCode: row.orders.order_code,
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

import type { ErrorReason } from '@app/common';
import { TRIP_REASONS, type DeliveryShift } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { dayOf } from '../../../shared/deliveries/delivery-days';
import { SESSIONS } from '../../../shared/deliveries/delivery-notices';
import { dayMonthYear } from '../../../shared/experience-grpc/notice-text';
import { Refusal } from '../../../shared/refusal';
import { readPoint } from '../../shared/infrastructure/delivery-stops';
import { takesShift } from '../domain/day-trips';
import type { StopRow, TripRow } from './trip-rows';

const WITH_TRIP = {
  orders: { select: { order_code: true, delivery_address: true } },
  delivery_trips: true,
} as const;

type Row = Prisma.deliveriesGetPayload<{ include: typeof WITH_TRIP }>;

/** In this order. Each one has to be a booking that this trip can take; what is wrong is told for all. */
export async function requireStops(
  tx: Prisma.TransactionClient,
  trip: TripRow,
  deliveryIds: readonly string[],
): Promise<StopRow[]> {
  const rows = await tx.deliveries.findMany({
    where: { id: { in: [...deliveryIds] } },
    include: WITH_TRIP,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const problems = deliveryIds.flatMap((id): ErrorReason[] => {
    const message = problemOf(byId.get(id), trip);
    if (!message) return [];
    return [{ code: TRIP_REASONS.STOP_NOT_POSSIBLE, message, field: id }];
  });
  if (problems.length) {
    throw new Refusal(TRIP_REASONS.STOP_NOT_POSSIBLE, problems);
  }
  return deliveryIds.map((id) => {
    const row = byId.get(id)!;
    return {
      deliveryId: id,
      arrivesAt: row.estimated_arrival_at,
      point: readPoint(row.orders.delivery_address),
    };
  });
}

function problemOf(row: Row | undefined, trip: TripRow): string | undefined {
  if (!row) return 'Không tìm thấy lần giao này.';
  const { orders: order, delivery_trips: other } = row;
  const name = `Đơn ${order.order_code}`;
  if (row.status !== 'BOOKED') return `${name} không còn chờ giao.`;
  const date = dayOf(row.delivery_date);
  if (date !== trip.date) return `${name} giao ngày ${dayMonthYear(date)}.`;
  const shift = row.shift as DeliveryShift;
  if (!takesShift(shift, trip.shift)) {
    return `${name} chỉ nhận buổi ${SESSIONS[shift]}.`;
  }
  const isFree =
    !other ||
    other.id === trip.id ||
    (other.status === 'DRAFT' && other.shift === trip.shift);
  return isFree ? undefined : `${name} đã ở chuyến ${other.trip_code}.`;
}

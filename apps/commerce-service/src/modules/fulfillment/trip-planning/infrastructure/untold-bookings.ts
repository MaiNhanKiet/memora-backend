import type { Prisma } from '../../../../../generated/prisma/client';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import type { V3Client } from '../../../shared/v3-client';
import { shiftsToCome } from '../../shared/domain/trip-times';
import type { UntoldBookings } from '../application/day-plan.repository';
import { isPlanned } from './day-plans';

interface Booking {
  readonly deliveryId: string;
  readonly orderCode: string;
}

/** Written once for a booking: the Manager has heard that it has no trip. */
const TOLD = { action: 'DELIVERY_WITHOUT_TRIP', entityType: 'deliveries' };

/** Of these bookings those the Manager has not heard of. They count as told now. The plan is locked. */
export async function takeUntold(
  tx: Prisma.TransactionClient,
  date: string,
  bookings: readonly Booking[],
): Promise<UntoldBookings> {
  const untold = [...(await withoutTold(tx, bookings))].sort((a, b) =>
    a.orderCode < b.orderCode ? -1 : 1,
  );
  for (const { deliveryId } of untold) {
    await recordAudit(tx, { ...TOLD, entityId: deliveryId });
  }
  return {
    date,
    deliveryIds: untold.map(({ deliveryId }) => deliveryId),
    orderCodes: untold.map(({ orderCode }) => orderCode),
  };
}

/** By day, the bookings without a trip that no plan looks at any more: the Manager decides. */
export async function readUntold(
  db: V3Client,
  lastDay: string,
  now: Date,
): Promise<ReadonlyMap<string, readonly Booking[]>> {
  const rows = await db.deliveries.findMany({
    where: {
      status: 'BOOKED',
      trip_id: null,
      delivery_date: { lte: toDateColumn(lastDay) },
    },
    select: {
      id: true,
      delivery_date: true,
      orders: { select: { order_code: true } },
    },
  });
  const bookings = rows.map((row) => ({
    deliveryId: row.id,
    orderCode: row.orders.order_code,
    date: dayOf(row.delivery_date),
  }));
  const days = new Map<string, Booking[]>();
  for (const booking of await withoutTold(db, bookings)) {
    const { date } = booking;
    days.set(date, [...(days.get(date) ?? []), booking]);
  }
  for (const date of days.keys()) {
    const isOver = !shiftsToCome(date, now).length;
    if (!isOver && !(await isPlanned(db, date))) days.delete(date);
  }
  return days;
}

async function withoutTold<T extends Booking>(
  db: V3Client,
  bookings: readonly T[],
): Promise<T[]> {
  if (!bookings.length) return [];
  const told = await db.audit_events.findMany({
    where: {
      action: TOLD.action,
      entity_type: TOLD.entityType,
      entity_id: { in: bookings.map(({ deliveryId }) => deliveryId) },
    },
    select: { entity_id: true },
  });
  const ids = new Set(told.map((row) => row.entity_id));
  return bookings.filter(({ deliveryId }) => !ids.has(deliveryId));
}

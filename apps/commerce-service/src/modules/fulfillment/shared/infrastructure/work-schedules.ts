import type { TripShift, WorkShift } from '@app/contracts';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import type { V3Client } from '../../../shared/v3-client';
import type { WorkSchedules } from '../domain/work-schedule';
import { FIXED_TRIP_STATES } from './delivery-stops';

/** Enough to say who works on `from` and every day after it. */
export async function readSchedules(
  db: V3Client,
  shipperUserIds: readonly string[],
  from: string,
): Promise<WorkSchedules> {
  const ofShippers = { shipper_user_id: { in: [...shipperUserIds] } };
  const rows = await db.shipper_schedules.findMany({
    where: {
      ...ofShippers,
      OR: [{ work_date: null }, { work_date: { gte: toDateColumn(from) } }],
    },
  });
  const trips = await db.delivery_trips.findMany({
    where: {
      ...ofShippers,
      trip_date: { gte: toDateColumn(from) },
      status: { in: FIXED_TRIP_STATES },
    },
    select: { shipper_user_id: true, trip_date: true, shift: true },
  });
  return {
    fixedTrips: trips.map((trip) => ({
      shipperUserId: trip.shipper_user_id,
      date: dayOf(trip.trip_date),
      shift: trip.shift as TripShift,
    })),
    weekly: rows.flatMap((row) =>
      row.weekday !== null && row.effective_from
        ? [
            {
              shipperUserId: row.shipper_user_id,
              weekday: row.weekday,
              effectiveFrom: dayOf(row.effective_from),
              shift: row.shift as WorkShift,
            },
          ]
        : [],
    ),
    special: rows.flatMap((row) =>
      row.work_date
        ? [
            {
              shipperUserId: row.shipper_user_id,
              date: dayOf(row.work_date),
              shift: row.shift as WorkShift,
              reason: row.reason ?? '',
            },
          ]
        : [],
    ),
  };
}

import type { TripShift } from '@app/contracts';
import { toDateColumn } from '../../../shared/deliveries/delivery-days';
import type { V3Client } from '../../../shared/v3-client';
import { freeShippers } from '../../shared/domain/work-schedule';
import { readSchedules } from '../../shared/infrastructure/work-schedules';

/** Of these: who works in the shift and has no trip in it, not even a DRAFT. */
export async function readFreeShippers(
  db: V3Client,
  { date, shift }: { readonly date: string; readonly shift: TripShift },
  shipperUserIds: readonly string[],
): Promise<string[]> {
  const schedules = await readSchedules(db, shipperUserIds, date);
  const drafts = await db.delivery_trips.findMany({
    where: { trip_date: toDateColumn(date), shift, status: 'DRAFT' },
    select: { shipper_user_id: true },
  });
  const busy = new Set(drafts.map((trip) => trip.shipper_user_id));
  return freeShippers(schedules, shipperUserIds, date, shift).filter(
    (id) => !busy.has(id),
  );
}

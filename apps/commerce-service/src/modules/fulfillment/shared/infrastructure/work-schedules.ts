import type { WorkShift } from '@app/contracts';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import type { V3Client } from '../../../shared/v3-client';
import type { WorkSchedules } from '../domain/work-schedule';

/** Enough to say who works on `from` and every day after it. */
export async function readSchedules(
  db: V3Client,
  shipperUserIds: readonly string[],
  from: string,
): Promise<WorkSchedules> {
  const rows = await db.shipper_schedules.findMany({
    where: {
      shipper_user_id: { in: [...shipperUserIds] },
      OR: [{ work_date: null }, { work_date: { gte: toDateColumn(from) } }],
    },
  });
  return {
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

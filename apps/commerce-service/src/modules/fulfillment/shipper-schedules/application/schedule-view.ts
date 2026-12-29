import type { ShipperSchedule, WeeklySchedule } from '@app/contracts';
import { addDays, weekdayOf } from '../../../shared/deliveries/delivery-days';
import { workOn, type WorkSchedules } from '../../shared/domain/work-schedule';
import type { Shipper } from './shipper-schedule.repository';

export function toShipperSchedule(
  { id, fullName }: Shipper,
  schedules: WorkSchedules,
  /** `store_holidays` of the settings. */
  holidays: readonly string[],
  from: string,
  days: number,
): ShipperSchedule {
  return {
    shipperUserId: id,
    fullName,
    weekly: weeklyOf(id, schedules, from),
    days: Array.from({ length: days }, (_, index) => {
      const date = addDays(from, index);
      const { shift, special } = workOn(schedules, id, date);
      return {
        date,
        weekday: weekdayOf(date),
        shift,
        isSpecial: special !== undefined,
        reason: special?.reason,
        isHoliday: holidays.includes(date),
      };
    }),
  };
}

/** The one in force on `from`, then those to come. */
function weeklyOf(
  shipperUserId: string,
  { weekly }: WorkSchedules,
  from: string,
): WeeklySchedule[] {
  const own = weekly.filter((row) => row.shipperUserId === shipperUserId);
  const starts = [...new Set(own.map((row) => row.effectiveFrom))].sort();
  const inForce = starts.filter((start) => start <= from).at(-1);
  return starts
    .filter((start) => start === inForce || start > from)
    .map((effectiveFrom) => ({
      effectiveFrom,
      days: own
        .filter((row) => row.effectiveFrom === effectiveFrom)
        .map(({ weekday, shift }) => ({ weekday, shift }))
        .sort((a, b) => a.weekday - b.weekday),
    }));
}

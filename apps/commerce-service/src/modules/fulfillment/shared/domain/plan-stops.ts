import { TRIP_SHIFTS, type TripShift } from '@app/contracts';
import type { KnownRoads } from '../../../shared/roads/driving-times';
import { planDay, type DayPlan, type DayStop } from './plan-day';
import { shippersOn, type WorkSchedules } from './work-schedule';

/** What the shop knows when it plans a day. */
export interface PlanBasis {
  readonly schedules: WorkSchedules;
  /** Active ones, from IAM. */
  readonly shipperUserIds: readonly string[];
  readonly stopMinutes: number;
  readonly roads: KnownRoads;
  /** See `RoutesToFill`. */
  readonly rounds?: number;
}

/** `planDay` with the shippers who can drive on that day, in these shifts. */
export function planStops<T extends DayStop>(
  date: string,
  stops: readonly T[],
  { schedules, shipperUserIds, stopMinutes, roads, rounds }: PlanBasis,
  shifts: readonly TripShift[] = TRIP_SHIFTS,
): DayPlan<T> {
  const free = shippersOn(schedules, shipperUserIds, date);
  const count = (shift: TripShift) =>
    shifts.includes(shift) ? free[shift] : 0;
  return planDay({
    stops,
    shippers: { MORNING: count('MORNING'), AFTERNOON: count('AFTERNOON') },
    stopMinutes,
    store: roads.store,
    secondsBetween: roads.secondsBetween,
    rounds,
  });
}

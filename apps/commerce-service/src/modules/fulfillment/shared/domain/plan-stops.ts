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
}

/** `planDay` with the shippers who work on that day. */
export function planStops<T extends DayStop>(
  date: string,
  stops: readonly T[],
  { schedules, shipperUserIds, stopMinutes, roads }: PlanBasis,
): DayPlan<T> {
  return planDay({
    stops,
    shippers: shippersOn(schedules, shipperUserIds, date),
    stopMinutes,
    store: roads.store,
    secondsBetween: roads.secondsBetween,
  });
}

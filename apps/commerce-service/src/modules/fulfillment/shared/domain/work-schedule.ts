import type { WorkShift } from '@app/contracts';
import { weekdayOf } from '../../../shared/deliveries/delivery-days';
import { TRIP_SHIFTS, type TripShift } from './plan-day';

/** One weekday of a weekly schedule. Days are `YYYY-MM-DD`, weekdays 1 (Monday) to 7. */
export interface WeeklyRow {
  readonly shipperUserId: string;
  readonly weekday: number;
  readonly effectiveFrom: string;
  readonly shift: WorkShift;
}

export interface SpecialDay {
  readonly shipperUserId: string;
  readonly date: string;
  readonly shift: WorkShift;
  readonly reason: string;
}

export interface WorkSchedules {
  readonly weekly: readonly WeeklyRow[];
  readonly special: readonly SpecialDay[];
}

export type ScheduleChange = { readonly shipperUserId: string } & (
  | {
      readonly kind: 'WEEKLY';
      readonly effectiveFrom: string;
      /** Monday first, all seven. */
      readonly shifts: readonly WorkShift[];
    }
  | {
      readonly kind: 'SPECIAL_DAY';
      readonly date: string;
      readonly shift: WorkShift;
      readonly reason: string;
    }
  | { readonly kind: 'NO_SPECIAL_DAY'; readonly date: string }
);

/**
 * A special day wins over the weekly schedule; of the weekly rows the latest one that has come. Without
 * any row the shipper does not work.
 */
export function workOn(
  { weekly, special }: WorkSchedules,
  shipperUserId: string,
  date: string,
): { readonly shift: WorkShift; readonly special?: SpecialDay } {
  const isOwn = (row: { shipperUserId: string }) =>
    row.shipperUserId === shipperUserId;
  const day = special.find((row) => isOwn(row) && row.date === date);
  if (day) return { shift: day.shift, special: day };
  const weekday = weekdayOf(date);
  const [row] = weekly
    .filter(
      (item) =>
        isOwn(item) && item.weekday === weekday && item.effectiveFrom <= date,
    )
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1));
  return { shift: row?.shift ?? 'OFF' };
}

/** How many of them work in each shift: one trip each. */
export function shippersOn(
  schedules: WorkSchedules,
  shipperUserIds: readonly string[],
  date: string,
): Record<TripShift, number> {
  const shifts = shipperUserIds.flatMap((id) =>
    tripsOf(workOn(schedules, id, date).shift),
  );
  const count = (shift: TripShift) =>
    shifts.filter((item) => item === shift).length;
  return { MORNING: count('MORNING'), AFTERNOON: count('AFTERNOON') };
}

export function applyChange(
  { weekly, special }: WorkSchedules,
  change: ScheduleChange,
): WorkSchedules {
  const { shipperUserId } = change;
  if (change.kind === 'WEEKLY') {
    const { effectiveFrom, shifts } = change;
    return {
      special,
      weekly: [
        ...weekly.filter(
          (row) =>
            row.shipperUserId !== shipperUserId ||
            row.effectiveFrom !== effectiveFrom,
        ),
        ...shifts.map((shift, index) => ({
          shipperUserId,
          weekday: index + 1,
          effectiveFrom,
          shift,
        })),
      ],
    };
  }
  const others = special.filter(
    (row) => row.shipperUserId !== shipperUserId || row.date !== change.date,
  );
  return {
    weekly,
    special:
      change.kind === 'NO_SPECIAL_DAY'
        ? others
        : [
            ...others,
            {
              shipperUserId,
              date: change.date,
              shift: change.shift,
              reason: change.reason,
            },
          ],
  };
}

/** The trips the shipper could make before and not any more. More time never takes a place away. */
export function lostTrips(
  before: WorkSchedules,
  after: WorkSchedules,
  shipperUserId: string,
  date: string,
): TripShift[] {
  const left = tripsOf(workOn(after, shipperUserId, date).shift);
  return tripsOf(workOn(before, shipperUserId, date).shift).filter(
    (shift) => !left.includes(shift),
  );
}

function tripsOf(shift: WorkShift): readonly TripShift[] {
  if (shift === 'OFF') return [];
  return shift === 'ALL_DAY' ? TRIP_SHIFTS : [shift];
}

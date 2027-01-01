import { TRIP_SHIFTS, type TripShift, type WorkShift } from '@app/contracts';
import { weekdayOf } from '../../../shared/deliveries/delivery-days';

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

/** A trip that is not planned again: PUBLISHED, on the way or back. */
export interface FixedTrip {
  readonly shipperUserId: string;
  readonly date: string;
  readonly shift: TripShift;
}

export interface WorkSchedules {
  readonly weekly: readonly WeeklyRow[];
  readonly special: readonly SpecialDay[];
  readonly fixedTrips: readonly FixedTrip[];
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
  { weekly, special }: Pick<WorkSchedules, 'weekly' | 'special'>,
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

export function worksIn(
  schedules: WorkSchedules,
  shipperUserId: string,
  date: string,
  shift: TripShift,
): boolean {
  return tripsOf(workOn(schedules, shipperUserId, date).shift).includes(shift);
}

/** Who can still get a trip in this shift: one each. */
export function freeShippers(
  schedules: WorkSchedules,
  shipperUserIds: readonly string[],
  date: string,
  shift: TripShift,
): string[] {
  const isTaken = (id: string) =>
    schedules.fixedTrips.some(
      (trip) =>
        trip.shipperUserId === id && trip.date === date && trip.shift === shift,
    );
  return shipperUserIds.filter(
    (id) => worksIn(schedules, id, date, shift) && !isTaken(id),
  );
}

/** How many can get a trip in each shift. */
export function shippersOn(
  schedules: WorkSchedules,
  shipperUserIds: readonly string[],
  date: string,
): Record<TripShift, number> {
  const count = (shift: TripShift) =>
    freeShippers(schedules, shipperUserIds, date, shift).length;
  return { MORNING: count('MORNING'), AFTERNOON: count('AFTERNOON') };
}

export function applyChange(
  schedules: WorkSchedules,
  change: ScheduleChange,
): WorkSchedules {
  const { weekly, special } = schedules;
  const { shipperUserId } = change;
  if (change.kind === 'WEEKLY') {
    const { effectiveFrom, shifts } = change;
    return {
      ...schedules,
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
    ...schedules,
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

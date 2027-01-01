import { TRIP_SHIFTS, type TripShift } from '@app/contracts';
import { momentOn } from '../../../shared/deliveries/delivery-days';

const MINUTE_MS = 60_000;

/** Vietnam time. */
const LEAVES: Readonly<Record<TripShift, string>> = {
  MORNING: '08:10',
  AFTERNOON: '13:10',
};

/** From leaving the store to being back (plan, section 1): until 11:30 and 17:30. */
export const ROAD_MINUTES: Readonly<Record<TripShift, number>> = {
  MORNING: 200,
  AFTERNOON: 260,
};

/** `date`: `YYYY-MM-DD` */
export function leavesAt(date: string, shift: TripShift): Date {
  return momentOn(date, LEAVES[shift]);
}

export function backBy(date: string, shift: TripShift): Date {
  return minutesLater(leavesAt(date, shift), ROAD_MINUTES[shift]);
}

/** Vietnam time. A trip that is not closed then is looked into (FUL-11). */
const CLOSED_BY: Readonly<Record<TripShift, string>> = {
  MORNING: '12:00',
  AFTERNOON: '18:00',
};

export function closedBy(date: string, shift: TripShift): Date {
  return momentOn(date, CLOSED_BY[shift]);
}

/** The shifts of the day that have not left the store. */
export function shiftsToCome(date: string, now: Date): TripShift[] {
  return TRIP_SHIFTS.filter((shift) => now < leavesAt(date, shift));
}

export function minutesLater(from: Date, minutes: number): Date {
  return new Date(from.getTime() + minutes * MINUTE_MS);
}

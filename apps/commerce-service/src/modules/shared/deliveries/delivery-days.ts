import { vietnamDate } from '../vietnam-day';

const DAY_MS = 24 * 60 * 60 * 1000;

/** `delivery_cutoff_time` and `delivery_booking_days` of the settings. */
export interface BookingRules {
  /** `HH:mm`, Vietnam time. */
  readonly cutoffTime: string;
  readonly bookingDays: number;
}

/** All days are `YYYY-MM-DD`. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  return new Date(date.getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** 1 is Monday, 7 is Sunday. */
export function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
}

/** Of a DATE column. */
export function dayOf(column: Date): string {
  return column.toISOString().slice(0, 10);
}

export function toDateColumn(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/** `time`: `HH:mm`, Vietnam time. */
export function momentOn(day: string, time: string): Date {
  return new Date(`${day}T${time}:00+07:00`);
}

/** From this moment on nothing is booked for the day, and its trips are planned. */
export function cutoffOf(day: string, cutoffTime: string): Date {
  return momentOn(addDays(day, -1), cutoffTime);
}

/** The first and the last day a customer can choose now (FUL-03). Holidays are not left out here. */
export function bookingWindow(
  now: Date,
  { cutoffTime, bookingDays }: BookingRules,
): { from: string; to: string } {
  const tomorrow = addDays(vietnamDate(now), 1);
  const from =
    now < cutoffOf(tomorrow, cutoffTime) ? tomorrow : addDays(tomorrow, 1);
  return { from, to: addDays(from, bookingDays - 1) };
}

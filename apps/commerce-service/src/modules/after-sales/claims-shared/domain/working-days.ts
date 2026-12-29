import {
  addDays,
  momentOn,
  weekdayOf,
} from '../../../shared/deliveries/delivery-days';
import { vietnamDate } from '../../../shared/vietnam-day';

/** Days are `YYYY-MM-DD` of Vietnam. */
const CLOSING_TIME = '21:00';
const SUNDAY = 7;

/** The day of the last of `days` working days after `from`; `from` itself for 0. */
export function workingDayAfter(
  from: string,
  days: number,
  holidays: readonly string[],
): string {
  let day = from;
  for (let left = days; left > 0;) {
    day = addDays(day, 1);
    if (weekdayOf(day) !== SUNDAY && !holidays.includes(day)) left -= 1;
  }
  return day;
}

/** When the store closes on the last of `days` working days. The day of `now` does not count. */
export function dueAfter(
  now: Date,
  days: number,
  holidays: readonly string[],
): Date {
  return momentOn(
    workingDayAfter(vietnamDate(now), days, holidays),
    CLOSING_TIME,
  );
}

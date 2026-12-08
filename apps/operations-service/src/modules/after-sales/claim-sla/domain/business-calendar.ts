/**
 * Business calendar for claim SLAs (MF04 5.3, decision L4). No Nest or Prisma imports.
 *
 * A business day is Monday to Saturday in Asia/Ho_Chi_Minh, except the dates in the holiday set.
 * Vietnam has no daylight saving, so the local time is the UTC instant plus a fixed 7 hours.
 * A due time is 23:59:59.999 local of the N-th business day AFTER the start day. A start day that
 * is not a business day contributes nothing, so a Sunday start with N = 1 is due at the end of Monday.
 */
export const VN_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` of the local (Asia/Ho_Chi_Minh) calendar day of an instant. */
export function localDateKey(instant: Date): string {
  return new Date(instant.getTime() + VN_UTC_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

/** Days since 1970-01-01 of a `YYYY-MM-DD` key, or undefined when the key is not a real date. */
export function dayNumber(dateKey: string): number | undefined {
  const match = DATE_KEY.exec(dateKey);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return undefined;
  }
  return Math.floor(ms / DAY_MS);
}

export function isValidDateKey(value: string): boolean {
  return dayNumber(value) !== undefined;
}

function keyOf(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday. 1970-01-01 was a Thursday. */
function weekday(day: number): number {
  return (((day + 4) % 7) + 7) % 7;
}

export function isBusinessDayNumber(
  day: number,
  holidays: ReadonlySet<string>,
): boolean {
  return weekday(day) !== 0 && !holidays.has(keyOf(day));
}

export function isBusinessDay(
  dateKey: string,
  holidays: ReadonlySet<string>,
): boolean {
  const day = dayNumber(dateKey);
  return day !== undefined && isBusinessDayNumber(day, holidays);
}

/** Largest number of days the calculator will walk, so a bad holiday set cannot loop forever. */
const MAX_WALK_DAYS = 3660;

/**
 * 23:59:59.999 local of the `businessDays`-th business day after the local day of `start`.
 * `businessDays` 0 returns the end of the start day itself.
 */
export function addBusinessDays(
  start: Date,
  businessDays: number,
  holidays: ReadonlySet<string>,
): Date {
  if (!Number.isInteger(businessDays) || businessDays < 0) {
    throw new RangeError('businessDays must be a non-negative integer');
  }
  const startDay = dayNumber(localDateKey(start));
  if (startDay === undefined) throw new RangeError('Invalid start instant');
  let day = startDay;
  let remaining = businessDays;
  let walked = 0;
  while (remaining > 0) {
    day += 1;
    walked += 1;
    if (walked > MAX_WALK_DAYS) {
      throw new RangeError('No business day found within the search window');
    }
    if (isBusinessDayNumber(day, holidays)) remaining -= 1;
  }
  // End of that local day = start of the next local day minus 1 ms, back in UTC.
  return new Date((day + 1) * DAY_MS - VN_UTC_OFFSET_MS - 1);
}

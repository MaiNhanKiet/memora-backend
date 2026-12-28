/** Days are those of Vietnam, which has no summer time. */
const OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` */
export function vietnamDate(at: Date): string {
  return new Date(at.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` of a day that exists. */
export function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  // 2026-02-30 would silently become another day.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function vietnamDayStart(at: Date): Date {
  return new Date(`${vietnamDate(at)}T00:00:00+07:00`);
}

/** 23:59:59 of the day that is `days` after `at`. */
export function vietnamDayEnd(at: Date, days: number): Date {
  const start = vietnamDayStart(at).getTime();
  return new Date(start + (days + 1) * DAY_MS - 1000);
}

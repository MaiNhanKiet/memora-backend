/**
 * B4, B11 (Leader decisions 2026-12-09): which calendar days a customer may book a home delivery
 * for. Pure rules: no Nest, Prisma or gRPC. Dates are `YYYY-MM-DD` Asia/Ho_Chi_Minh calendar days.
 *
 * - No home delivery on a Sunday or a business holiday (the claim SLA holiday list).
 * - At most `windowDays` calendar days after today (central configuration
 *   DELIVERY_BOOKING_WINDOW_DAYS, default 30), checked when a customer books or changes a date;
 *   bookings already made further out are kept.
 * The E+2 earliest day (still calendar days) and the D-1 payment cutoff are checked separately.
 */
export const DELIVERY_DATE_NOT_AVAILABLE = 'DELIVERY_DATE_NOT_AVAILABLE';

const DAY_MS = 86_400_000;

export function addCalendarDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** The last date a customer may book on the local day `today`. */
export function lastBookableDeliveryDate(
  today: string,
  windowDays: number,
): string {
  return addCalendarDays(today, windowDays);
}

export function isSunday(date: string): boolean {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay() === 0;
}

/** False on a Sunday, on a holiday, or after the booking window that starts on `today`. */
export function isDeliveryDateOpen(
  date: string,
  today: string,
  holidays: ReadonlySet<string>,
  windowDays: number,
): boolean {
  return (
    !isSunday(date) &&
    !holidays.has(date) &&
    date <= lastBookableDeliveryDate(today, windowDays)
  );
}

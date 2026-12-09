/**
 * B2 (Leader decision 2026-12-09, docs/plans/active/business-decisions-1209.md WP5): how long an
 * unpaid home-delivery booking is held. Pure rules: no Nest, Prisma or gRPC.
 *
 * - The booking cutoff of a date is 15:00 (configurable) Vietnam time on the day before. A date
 *   can be booked, and a booking changed, only before its cutoff.
 * - A booking is held until min(start of the unpaid cycle + 24 hours, booking cutoff). Unless the
 *   order is fully paid (P3 and any redelivery fee) at that time, the booking is released.
 * - The cycle starts at the first booking. A reschedule during the cycle keeps the start, so it
 *   never renews the 24 hours. A booking after a release for non-payment, or after the previous
 *   hold was confirmed paid, starts a new cycle.
 * - A reminder goes 12 hours before the hold ends, once per cycle, and only when at least 12 hours
 *   remain at booking; the booking confirmation always states the hold deadline.
 */
import { addCalendarDays } from './delivery-date-policy';

export const DELIVERY_HOLD_MS = 24 * 3_600_000;
export const DELIVERY_HOLD_REMINDER_LEAD_MS = 12 * 3_600_000;
export const DEFAULT_DELIVERY_BOOKING_CUTOFF_TIME = '15:00';

/** `cutoffTime` (HH:mm) Vietnam time on the day before `date` (YYYY-MM-DD). */
export function deliveryBookingCutoff(date: string, cutoffTime: string): Date {
  return new Date(`${addCalendarDays(date, -1)}T${cutoffTime}:00+07:00`);
}

export interface PreviousDeliveryHold {
  /** Start of the previous booking's cycle; absent for a booking made before B2. */
  readonly startedAt?: Date;
  /** The previous booking's payment gate was settled as paid in time. */
  readonly paidInTime: boolean;
}

/** Start of the hold cycle of a booking made at `now`, replacing `previous` if any. */
export function deliveryHoldStart(
  now: Date,
  previous?: PreviousDeliveryHold,
): Date {
  return previous && !previous.paidInTime && previous.startedAt
    ? previous.startedAt
    : now;
}

/** min(cycle start + 24 hours, booking cutoff of the booked date). */
export function deliveryHoldDeadline(
  holdStart: Date,
  bookingCutoff: Date,
): Date {
  return new Date(
    Math.min(holdStart.getTime() + DELIVERY_HOLD_MS, bookingCutoff.getTime()),
  );
}

/** When to send the hold reminder, or undefined when less than 12 hours remain at `now`. */
export function deliveryHoldReminderAt(
  deadline: Date,
  now: Date,
): Date | undefined {
  const due = deadline.getTime() - DELIVERY_HOLD_REMINDER_LEAD_MS;
  return due >= now.getTime() ? new Date(due) : undefined;
}

/**
 * A current booking can be changed before the booking cutoff of its date; an unpaid one only
 * while its hold lasts (after that the release job decides).
 */
export function canChangeDeliveryBooking(input: {
  readonly now: Date;
  readonly bookingCutoff: Date;
  readonly holdDeadline?: Date;
  readonly paidInTime: boolean;
}): boolean {
  return (
    input.now < input.bookingCutoff &&
    (input.paidInTime || !input.holdDeadline || input.now < input.holdDeadline)
  );
}

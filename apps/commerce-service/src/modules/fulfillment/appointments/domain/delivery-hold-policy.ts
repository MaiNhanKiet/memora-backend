/**
 * B2 (Leader decision 2026-12-09, docs/plans/archive/business-decisions-1209.md WP5): how long an
 * unpaid home-delivery booking is held. Pure rules: no Nest, Prisma or gRPC.
 *
 * The hours and the cutoff time are central configurations (plan platform-audit-and-configurations
 * A1: DELIVERY_BOOKING_CUTOFF_TIME 15:00, DELIVERY_HOLD_HOURS 24, DELIVERY_HOLD_REMINDER_HOURS 12)
 * passed in by the caller. A change applies to bookings made after it: the deadline and the
 * reminder time of a booking are fixed when it is made (stored payment_deadline_at and the due_at
 * of its DELIVERY_HOLD_REMINDER event).
 *
 * - The booking cutoff of a date is the cutoff time, Vietnam time, on the day before. A date can be
 *   booked, and a booking changed, only before its cutoff.
 * - A booking is held until min(start of the unpaid cycle + hold hours, booking cutoff). Unless the
 *   order is fully paid (P3 and any redelivery fee) at that time, the booking is released.
 * - The cycle starts at the first booking. A reschedule during the cycle keeps the start, so it
 *   never renews the hold. A booking after a release for non-payment, or after the previous hold
 *   was confirmed paid, starts a new cycle.
 * - A reminder goes reminder hours before the hold ends (none when 0), once per cycle, and only
 *   when at least that long remains at booking; the booking confirmation always states the hold
 *   deadline.
 */
import { addCalendarDays } from './delivery-date-policy';

const HOUR_MS = 3_600_000;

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

/** min(cycle start + hold hours, booking cutoff of the booked date). */
export function deliveryHoldDeadline(
  holdStart: Date,
  bookingCutoff: Date,
  holdHours: number,
): Date {
  return new Date(
    Math.min(
      holdStart.getTime() + holdHours * HOUR_MS,
      bookingCutoff.getTime(),
    ),
  );
}

/**
 * When to send the hold reminder: `reminderHours` before the deadline. Undefined when the reminder
 * is off (0) or less than `reminderHours` remain at `now`.
 */
export function deliveryHoldReminderAt(
  deadline: Date,
  now: Date,
  reminderHours: number,
): Date | undefined {
  if (reminderHours <= 0) return undefined;
  const due = deadline.getTime() - reminderHours * HOUR_MS;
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

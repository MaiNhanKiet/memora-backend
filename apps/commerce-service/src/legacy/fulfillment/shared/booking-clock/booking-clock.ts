/**
 * B11 (Leader decision 09/12/2026, docs/plans/archive/business-decisions-1209.md WP8): the 30-day
 * clock of a home-delivery order that has no valid booking.
 *
 * - START: the "QC passed, please book" email was sent for a DELIVERY order (the clock runs).
 * - PAUSE VALID_BOOKING: the customer booked a date. PAUSE STORE_UNSCHEDULED: the Store removed the
 *   booking and invited the customer to choose again; the clock stays paused until the next booking.
 * - RESUME: the booking was released for non-payment (B2), or the customer declined the D-1 window
 *   and the booking was removed (04b).
 * - END: the order was handed over, or it switched to Store pickup.
 *
 * The clock only flags the order and tells the Manager; it never cancels or changes the order.
 */

export const BOOKING_CLOCK_LIMIT_SECONDS = 30 * 86_400;

export const BOOKING_CLOCK_PAUSE_REASONS = [
  'VALID_BOOKING',
  'STORE_UNSCHEDULED',
] as const;
export type BookingClockPauseReason =
  (typeof BOOKING_CLOCK_PAUSE_REASONS)[number];

export const BOOKING_CLOCK_END_REASONS = [
  'HANDED_OVER',
  'SWITCHED_TO_PICKUP',
] as const;
export type BookingClockEndReason = (typeof BOOKING_CLOCK_END_REASONS)[number];

export interface BookingClockState {
  readonly startedAt: Date;
  readonly accumulatedSeconds: number;
  /** Set while the clock runs. */
  readonly runningSince?: Date;
  /** Set while the clock does not run (a pause reason, or the end reason once ended). */
  readonly pausedReason?: BookingClockPauseReason | BookingClockEndReason;
  readonly endedAt?: Date;
}

export type BookingClockTransition =
  | { readonly type: 'START' }
  | { readonly type: 'PAUSE'; readonly reason: BookingClockPauseReason }
  | { readonly type: 'RESUME' }
  | { readonly type: 'END'; readonly reason: BookingClockEndReason };

function secondsBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 1000));
}

/**
 * The state after `transition` at `at`, or undefined when it changes nothing: START of a clock
 * that exists, anything but START without a clock, anything on an ended clock, PAUSE with the
 * current reason, RESUME of a running clock.
 */
export function applyBookingClockTransition(
  state: BookingClockState | undefined,
  transition: BookingClockTransition,
  at: Date,
): BookingClockState | undefined {
  if (!state)
    return transition.type === 'START'
      ? { startedAt: at, accumulatedSeconds: 0, runningSince: at }
      : undefined;
  if (state.endedAt || transition.type === 'START') return undefined;
  const accumulatedSeconds =
    state.accumulatedSeconds +
    (state.runningSince ? secondsBetween(state.runningSince, at) : 0);
  if (transition.type === 'RESUME')
    return state.runningSince
      ? undefined
      : { ...state, runningSince: at, pausedReason: undefined };
  if (transition.type === 'PAUSE')
    return !state.runningSince && state.pausedReason === transition.reason
      ? undefined
      : {
          ...state,
          accumulatedSeconds,
          runningSince: undefined,
          pausedReason: transition.reason,
        };
  return {
    ...state,
    accumulatedSeconds,
    runningSince: undefined,
    pausedReason: transition.reason,
    endedAt: at,
  };
}

/** Seconds without a valid booking up to `now`. */
export function bookingClockSeconds(
  state: BookingClockState,
  now: Date,
): number {
  return (
    state.accumulatedSeconds +
    (state.runningSince ? secondsBetween(state.runningSince, now) : 0)
  );
}

/** An open clock that reached 30 days. */
export function isBookingClockOverdue(
  state: BookingClockState,
  now: Date,
): boolean {
  return (
    !state.endedAt &&
    bookingClockSeconds(state, now) >= BOOKING_CLOCK_LIMIT_SECONDS
  );
}

export interface BookingClockStep {
  readonly at: Date;
  readonly transition: BookingClockTransition;
}

/**
 * Backfill: replays the history of an order from the real QC email time. Steps are applied in
 * time order; a step before the start is ignored.
 */
export function replayBookingClock(
  startedAt: Date,
  steps: readonly BookingClockStep[],
): BookingClockState {
  let state = applyBookingClockTransition(
    undefined,
    { type: 'START' },
    startedAt,
  ) as BookingClockState;
  const ordered = [...steps]
    .filter((step) => step.at >= startedAt)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const step of ordered)
    state =
      applyBookingClockTransition(state, step.transition, step.at) ?? state;
  return state;
}

/** A past home-delivery booking of the order, as the backfill reads it. */
export interface BookingHistoryEntry {
  readonly bookedAt: Date;
  /** Set when the booking was released for non-payment (B2) or declined by the customer (04b). */
  readonly releasedAt?: Date;
  /** Set when the Store unscheduled the booking (B5). */
  readonly unscheduledAt?: Date;
}

/**
 * Backfill: the clock steps a past booking implies, mirroring the live hooks. A booking pauses
 * the clock; a release for non-payment resumes it; a Store unschedule keeps it paused until the
 * next booking. Any other end of a booking (reschedule, failed attempt) does not resume it.
 */
export function bookingHistorySteps(
  entries: readonly BookingHistoryEntry[],
): BookingClockStep[] {
  return entries.flatMap((entry) => [
    {
      at: entry.bookedAt,
      transition: { type: 'PAUSE', reason: 'VALID_BOOKING' } as const,
    },
    ...(entry.releasedAt
      ? [{ at: entry.releasedAt, transition: { type: 'RESUME' } as const }]
      : []),
    ...(entry.unscheduledAt
      ? [
          {
            at: entry.unscheduledAt,
            transition: {
              type: 'PAUSE',
              reason: 'STORE_UNSCHEDULED',
            } as const,
          },
        ]
      : []),
  ]);
}

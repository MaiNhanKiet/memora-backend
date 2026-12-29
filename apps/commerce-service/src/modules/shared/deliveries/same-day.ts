import { DELIVERY_REQUEST_REASONS } from '@app/contracts';
import { vietnamDate } from '../vietnam-day';
import { momentOn } from './delivery-days';

const DECISION_MS = 60 * 60 * 1000;

/** `delivery_same_day_cutoff_time` and `store_holidays` of the settings. */
export interface SameDayRules {
  /** `HH:mm`, Vietnam time. */
  readonly sameDayCutoffTime: string;
  readonly holidays: readonly string[];
}

/** Customers ask for `day` itself before `from`, the store decides until `until` (FUL-15). */
export function sameDayDecision(
  day: string,
  sameDayCutoffTime: string,
): { readonly from: Date; readonly until: Date } {
  const from = momentOn(day, sameDayCutoffTime);
  return { from, until: new Date(from.getTime() + DECISION_MS) };
}

/** Why the rings cannot come today: a code of DELIVERY_REQUEST_REASONS. Who drives is not asked here. */
export function sameDayRefusal(
  {
    isPaid,
    booking,
  }: {
    readonly isPaid: boolean;
    /** Not out for delivery. */
    readonly booking?: { readonly date: string; readonly isPublished: boolean };
  },
  { sameDayCutoffTime, holidays }: SameDayRules,
  now: Date,
): string | undefined {
  const today = vietnamDate(now);
  if (!isBookedLater({ isPaid, booking }, today)) {
    return DELIVERY_REQUEST_REASONS.SAME_DAY_NOT_BOOKED;
  }
  const isOpen =
    !holidays.includes(today) &&
    now < sameDayDecision(today, sameDayCutoffTime).from;
  return isOpen ? undefined : DELIVERY_REQUEST_REASONS.SAME_DAY_CLOSED;
}

/** Paid, booked from tomorrow on, and its trip is not announced. */
export function isBookedLater(
  { isPaid, booking }: Parameters<typeof sameDayRefusal>[0],
  today: string,
): boolean {
  return (
    isPaid &&
    booking !== undefined &&
    booking.date > today &&
    !booking.isPublished
  );
}

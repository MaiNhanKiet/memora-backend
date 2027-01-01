import {
  CLOSING_TIME,
  dueAfter,
  workingDayAfter,
} from '../../../shared/claims/working-days';
import { addDays, momentOn } from '../../../shared/deliveries/delivery-days';
import { vietnamDate } from '../../../shared/vietnam-day';
import { stageOf, waitsForRenewal, type QuoteRequest } from './quote-request';

/** How soon the store means to answer. Nothing closes when it does not. */
export interface ResponseRules {
  /** Working days for the Jeweler and the Manager together. */
  readonly days: number;
  readonly holidays: readonly string[];
}

/**
 * Since when the customer waits for an answer; undefined when it is not the turn of the store. A return
 * to the Jeweler does not start it again: the customer waits all along.
 */
export function waitingSince(
  request: Pick<
    QuoteRequest,
    'status' | 'designStatus' | 'quotes' | 'createdAt'
  >,
): Date | undefined {
  // Another version was ordered: nobody waits for this one.
  if (request.designStatus === 'ORDERED') return undefined;
  const stage = stageOf(request);
  if (stage !== 'WAITING_REVIEW' && stage !== 'WAITING_PRICE') return undefined;
  if (!waitsForRenewal(request)) return request.createdAt;
  const [{ respondedAt, validUntil }] = request.quotes;
  return respondedAt ?? validUntil;
}

/** When the store closes on the last of the days. The day the customer asked does not count. */
export function respondBy(since: Date, { days, holidays }: ResponseRules) {
  return dueAfter(since, days, holidays);
}

/** Who waits since before this moment should have had an answer by `now`. */
export function overdueBefore(
  now: Date,
  { days, holidays }: ResponseRules,
): Date {
  let day = vietnamDate(now);
  while (momentOn(workingDayAfter(day, days, holidays), CLOSING_TIME) >= now) {
    day = addDays(day, -1);
  }
  return momentOn(addDays(day, 1), '00:00');
}

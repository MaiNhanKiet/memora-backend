import type { NoticedOrder } from '../../shared/domain/open-print';

/** Section 4 of the Personalization document: the customer is asked again, then the Manager is told. */
const CUSTOMER_DAYS = [3, 7, 14] as const;
export const STALE_DAYS = 30;
export const FIRST_REMINDER_DAYS = CUSTOMER_DAYS[0];

export const DAY_MS = 24 * 60 * 60_000;

/** A PROCESSING order with an engraving that is not confirmed. */
export interface WaitingOrder extends NoticedOrder {
  /** Otherwise only the choice or the confirmation is missing. */
  readonly isPrintMissing: boolean;
  /** Since the deposit, or since the last thing that happened to its engravings. */
  readonly since: Date;
}

/** The last reminder that is due. Those a program slept through are not sent late, all at once. */
export function dueReminder(
  { since }: Pick<WaitingOrder, 'since'>,
  now: Date,
): number | undefined {
  const days = (now.getTime() - since.getTime()) / DAY_MS;
  return [...CUSTOMER_DAYS, STALE_DAYS].filter((step) => step <= days).at(-1);
}

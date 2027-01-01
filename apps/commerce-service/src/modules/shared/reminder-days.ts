/** An order or a claim that waits for its customer: they are asked again, then the Manager is told. */
const CUSTOMER_DAYS = [3, 7, 14] as const;
export const STALE_DAYS = 30;
export const FIRST_REMINDER_DAYS = CUSTOMER_DAYS[0];
/** The shortest first. */
export const REMINDER_DAYS: readonly number[] = [...CUSTOMER_DAYS, STALE_DAYS];

export const DAY_MS = 24 * 60 * 60_000;

/** The last reminder that is due. Those a program slept through are not sent late, all at once. */
export function dueReminder(
  { since }: { readonly since: Date },
  now: Date,
): number | undefined {
  const days = (now.getTime() - since.getTime()) / DAY_MS;
  return REMINDER_DAYS.filter((step) => step <= days).at(-1);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days after the last answer of the Manager. */
export const REMINDER_DAYS = [3, 7] as const;
/** Three days after the last reminder. */
export const STALE_DAYS = 10;

export type Reminder =
  | { readonly to: 'CUSTOMER'; readonly days: (typeof REMINDER_DAYS)[number] }
  | { readonly to: 'MANAGER'; readonly days: typeof STALE_DAYS };

/** What is due now for an order whose customer did not choose. Only the last one, never two at once. */
export function reminderDue(answeredAt: Date, now: Date): Reminder | undefined {
  const waited = (now.getTime() - answeredAt.getTime()) / DAY_MS;
  if (waited >= STALE_DAYS) return { to: 'MANAGER', days: STALE_DAYS };
  const days = REMINDER_DAYS.findLast((day) => waited >= day);
  return days && { to: 'CUSTOMER', days };
}

/** Orders answered after this have nothing due yet. */
export function firstReminderBefore(now: Date): Date {
  return new Date(now.getTime() - REMINDER_DAYS[0] * DAY_MS);
}

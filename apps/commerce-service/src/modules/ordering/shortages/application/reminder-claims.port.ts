export const REMINDER_CLAIMS = Symbol('REMINDER_CLAIMS');

/**
 * Which instance sends a reminder. It only saves calls: the event key of the notice is what keeps it
 * from arriving twice.
 */
export interface ReminderClaims {
  /** False: it was sent a moment ago, here or by another instance. */
  take(eventKey: string): Promise<boolean>;
}

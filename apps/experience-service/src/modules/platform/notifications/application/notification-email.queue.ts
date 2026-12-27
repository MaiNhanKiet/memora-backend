import type { StoredNotification } from './notification.repository';

export const NOTIFICATION_EMAIL_QUEUE = Symbol('NOTIFICATION_EMAIL_QUEUE');

/** KEEP: the row stays PENDING and is tried again later. */
export type PendingEmailResult = 'SENT' | 'NONE' | 'FAILED' | 'KEEP';

/**
 * The email queue is the table itself: rows with `email_status = PENDING`, oldest first. It also
 * works for rows another service inserted.
 */
export interface NotificationEmailQueue {
  /** Gives up on rows created before `createdBefore`; returns how many. */
  failOlderThan(createdBefore: Date): Promise<number>;
  /**
   * Locks one row, passes it to `handle` and stores the result. Another worker skips the locked
   * row, so an email is never sent by two workers. False: nothing left to do.
   */
  processNext(
    query: {
      readonly createdAfter: Date;
      readonly skipIds: readonly string[];
    },
    handle: (notice: StoredNotification) => Promise<PendingEmailResult>,
  ): Promise<boolean>;
}

export const NOTIFICATION_EMAIL_WAKEUP = Symbol('NOTIFICATION_EMAIL_WAKEUP');

/** Starts the email job now instead of at its next tick. */
export interface NotificationEmailWakeup {
  wake(): void;
}

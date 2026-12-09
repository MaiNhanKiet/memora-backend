import { memoraQueueName } from '@app/queue';

/** BullMQ queue of email delivery on the shared Redis (DB 2). */
export const NOTIFICATION_DELIVERY_QUEUE = memoraQueueName(
  'experience',
  'notification-delivery',
);
export const NOTIFICATION_SEND_JOB_NAME = 'send';

/** One run plus four retries, exponential backoff starting at 30 s. */
export const NOTIFICATION_MAX_ATTEMPTS = 5;
export const NOTIFICATION_BACKOFF_DELAY_MS = 30_000;
export const NOTIFICATION_WORKER_CONCURRENCY = 5;

export const NOTIFICATION_SWEEP_INTERVAL_MS = 5 * 60_000;
/** Rows younger than this are left to the job that was just queued for them. */
export const NOTIFICATION_SWEEP_MIN_AGE_MS = 2 * 60_000;
export const NOTIFICATION_SWEEP_BATCH_SIZE = 100;

/** Retention worker: once a day, first run 10 minutes after boot, at most 20 x 500 rows a run. */
export const NOTIFICATION_RETENTION_INTERVAL_MS = 24 * 60 * 60_000;
export const NOTIFICATION_RETENTION_FIRST_RUN_MS = 10 * 60_000;
export const NOTIFICATION_RETENTION_BATCH_SIZE = 500;
export const NOTIFICATION_RETENTION_MAX_BATCHES = 20;

/** Inbox list page size. */
export const INBOX_DEFAULT_LIMIT = 20;
export const INBOX_MAX_LIMIT = 100;

export const NotificationFailureReason = {
  EMAIL_NOT_CONFIGURED: 'EMAIL_NOT_CONFIGURED',
  EMAIL_SEND_FAILED: 'EMAIL_SEND_FAILED',
  RECIPIENT_EMAIL_MISSING: 'RECIPIENT_EMAIL_MISSING',
} as const;

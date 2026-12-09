import { assertQueueName, memoraQueueName } from '@app/queue';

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

/**
 * BullMQ queue of push delivery (FCM, plan section 7): one job per PUSH delivery, jobId = delivery
 * id, retried independently per device.
 */
export const NOTIFICATION_PUSH_QUEUE = assertQueueName('platform-push');
export const NOTIFICATION_PUSH_JOB_NAME = 'send';
export const NOTIFICATION_PUSH_MAX_ATTEMPTS = 5;
export const NOTIFICATION_PUSH_BACKOFF_DELAY_MS = 15_000;
export const NOTIFICATION_PUSH_WORKER_CONCURRENCY = 10;
/** Push body shown on the device (the inbox keeps the full text); keeps the FCM payload small. */
export const NOTIFICATION_PUSH_BODY_MAX_LENGTH = 500;

/**
 * Transactional outbox dispatcher (plan section 8). Rows are claimed with FOR UPDATE SKIP LOCKED
 * and a 30 s lease; a failed row is retried with a growing delay and becomes FAILED after 10
 * attempts. DONE rows are purged after 7 days.
 */
export const OUTBOX_LEASE_MS = 30_000;
export const OUTBOX_BATCH_SIZE = 50;
export const OUTBOX_MAX_ATTEMPTS = 10;
export const OUTBOX_BACKOFF_BASE_MS = 5_000;
export const OUTBOX_BACKOFF_MAX_MS = 10 * 60_000;
/** Per-row budget, well under the lease, so a slow Redis never lets a lease expire mid-batch. */
export const OUTBOX_ROW_TIMEOUT_MS = 10_000;
export const OUTBOX_POLL_INTERVAL_MS = 1_000;
/** Pause after a failed claim (database outage) before the next poll. */
export const OUTBOX_ERROR_PAUSE_MS = 10_000;
export const OUTBOX_DONE_RETENTION_MS = 7 * 24 * 60 * 60_000;
export const OUTBOX_PURGE_INTERVAL_MS = 60 * 60_000;
export const OUTBOX_PURGE_FIRST_RUN_MS = 2 * 60_000;
export const OUTBOX_PURGE_BATCH_SIZE = 1_000;
export const OUTBOX_PURGE_MAX_BATCHES = 20;
/** Periodic log line with the pending/FAILED outbox rows and FAILED deliveries of the last day. */
export const OUTBOX_SUMMARY_INTERVAL_MS = 5 * 60_000;
export const OUTBOX_SUMMARY_WINDOW_MS = 24 * 60 * 60_000;

export const NotificationFailureReason = {
  EMAIL_NOT_CONFIGURED: 'EMAIL_NOT_CONFIGURED',
  EMAIL_SEND_FAILED: 'EMAIL_SEND_FAILED',
  RECIPIENT_EMAIL_MISSING: 'RECIPIENT_EMAIL_MISSING',
  /** Push turned off (PUSH_ENABLED=false or no credentials) after the delivery was created. */
  PUSH_DISABLED: 'PUSH_DISABLED',
  PUSH_SEND_FAILED: 'PUSH_SEND_FAILED',
  /** FCM rejected the token: the device was deactivated. */
  PUSH_TOKEN_INVALID: 'PUSH_TOKEN_INVALID',
  PUSH_DEVICE_INACTIVE: 'PUSH_DEVICE_INACTIVE',
  /** The installation now belongs to another user (account switch). */
  PUSH_DEVICE_REASSIGNED: 'PUSH_DEVICE_REASSIGNED',
  PUSH_NOTIFICATION_DELETED: 'PUSH_NOTIFICATION_DELETED',
} as const;

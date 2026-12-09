import { memoraQueueName } from '@app/queue';

/** DATA-01 (WP-C3): BullMQ queue of the data-rights execution (shared Redis, QUEUE_REDIS_*). */
export const DATA_RIGHTS_EXECUTION_QUEUE = memoraQueueName(
  'experience',
  'data-rights-execution',
);
export const DATA_RIGHTS_EXECUTION_JOB_NAME = 'execute';
/** Infrastructure failures (database, Redis) only; step failures end the request as FAILED. */
export const DATA_RIGHTS_JOB_ATTEMPTS = 3;
export const DATA_RIGHTS_JOB_BACKOFF_MS = 30_000;
/** One run at a time per instance: steps call other services and move files. */
export const DATA_RIGHTS_WORKER_CONCURRENCY = 1;

/** Hourly sweep that deletes export archives whose 7 days are over. */
export const DATA_EXPORT_EXPIRY_INTERVAL_MS = 60 * 60 * 1000;
export const DATA_EXPORT_EXPIRY_BATCH = 50;

/** Raw bytes allowed in one export archive (JSON plus files); above it the export FAILS. */
export const DATA_EXPORT_MAX_BYTES = 200 * 1024 * 1024;

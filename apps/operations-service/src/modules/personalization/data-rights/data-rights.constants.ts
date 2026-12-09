import { memoraQueueName } from '@app/queue';

/** BullMQ queue of the DATA-01 artwork retention (locked artwork deleted after the warranty). */
export const ARTWORK_RETENTION_QUEUE = memoraQueueName(
  'personalization',
  'artwork-retention',
);
export const ARTWORK_RETENTION_JOB_NAME = 'delete-due-artwork';
export const ARTWORK_RETENTION_SCHEDULER_ID = 'artwork-retention-every-hour';
export const ARTWORK_RETENTION_INTERVAL_MS = 60 * 60 * 1000;

/** Lifetime of the read URLs handed to the Experience export job. */
export const DATA_SUBJECT_FILE_URL_TTL_SECONDS = 1800;

import { memoraQueueName } from '@app/queue';

/** BullMQ queue of the C2 order source-data purge. */
export const ORDER_SOURCE_PURGE_QUEUE = memoraQueueName(
  'personalization',
  'order-source-purge',
);
export const ORDER_SOURCE_PURGE_JOB_NAME = 'purge';
export const ORDER_SOURCE_PURGE_SCHEDULER_ID = 'order-source-purge-every-hour';
export const ORDER_SOURCE_PURGE_INTERVAL_MS = 60 * 60 * 1000;

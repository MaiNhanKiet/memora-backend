import { Logger, type OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { QueueRedisEnv } from '@app/config';
import { createBullMqSharedOptions } from '@app/queue';
import {
  NOTIFICATION_BACKOFF_DELAY_MS,
  NOTIFICATION_DELIVERY_QUEUE,
  NOTIFICATION_MAX_ATTEMPTS,
  NOTIFICATION_SEND_JOB_NAME,
} from '../application/notification.constants';
import type {
  NotificationDeliveryJob,
  NotificationQueuePort,
} from '../application/notification-queue.port';

/**
 * Producer side of email delivery. jobId = notification id, so queueing the same row twice
 * (RPC and sweeper) is a no-op. The connection is lazy: a Redis outage fails `enqueue`, not boot.
 */
export class BullMqNotificationQueue
  implements NotificationQueuePort, OnModuleDestroy
{
  readonly available = true;
  private readonly queue: Queue;

  constructor(queueRedis: QueueRedisEnv) {
    this.queue = new Queue(
      NOTIFICATION_DELIVERY_QUEUE,
      createBullMqSharedOptions({ ...queueRedis, role: 'producer' }),
    );
    this.queue.on('error', (error: Error) => {
      new Logger('NotificationQueue').error(
        `Notification queue error: ${error.name}`,
      );
    });
  }

  async enqueue(job: NotificationDeliveryJob): Promise<void> {
    await this.queue.add(
      NOTIFICATION_SEND_JOB_NAME,
      { notificationId: job.notificationId },
      {
        jobId: job.notificationId,
        delay: Math.max(0, job.delayMs),
        attempts: NOTIFICATION_MAX_ATTEMPTS,
        backoff: { type: 'exponential', delay: NOTIFICATION_BACKOFF_DELAY_MS },
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}

/** Used when QUEUE_REDIS_* is not set: rows stay PENDING until a sweeper can queue them. */
export class UnconfiguredNotificationQueue implements NotificationQueuePort {
  readonly available = false;

  enqueue(): Promise<void> {
    return Promise.reject(new Error('Notification queue is not configured'));
  }
}

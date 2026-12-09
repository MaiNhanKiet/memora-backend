import { Logger, type OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { QueueRedisEnv } from '@app/config';
import { createBullMqSharedOptions } from '@app/queue';
import {
  NOTIFICATION_BACKOFF_DELAY_MS,
  NOTIFICATION_DELIVERY_QUEUE,
  NOTIFICATION_MAX_ATTEMPTS,
  NOTIFICATION_PUSH_BACKOFF_DELAY_MS,
  NOTIFICATION_PUSH_JOB_NAME,
  NOTIFICATION_PUSH_MAX_ATTEMPTS,
  NOTIFICATION_PUSH_QUEUE,
  NOTIFICATION_SEND_JOB_NAME,
} from '../application/notification.constants';
import type {
  NotificationDeliveryJob,
  NotificationQueuePort,
} from '../application/notification-queue.port';

export interface NotificationQueueSpec {
  readonly queueName: string;
  readonly jobName: string;
  readonly attempts: number;
  readonly backoffMs: number;
}

/** Email delivery queue (unchanged): 5 attempts, exponential backoff from 30 s. */
export const EMAIL_QUEUE_SPEC: NotificationQueueSpec = {
  queueName: NOTIFICATION_DELIVERY_QUEUE,
  jobName: NOTIFICATION_SEND_JOB_NAME,
  attempts: NOTIFICATION_MAX_ATTEMPTS,
  backoffMs: NOTIFICATION_BACKOFF_DELAY_MS,
};

/** `platform-push`: one job per device, 5 attempts, exponential backoff from 15 s. */
export const PUSH_QUEUE_SPEC: NotificationQueueSpec = {
  queueName: NOTIFICATION_PUSH_QUEUE,
  jobName: NOTIFICATION_PUSH_JOB_NAME,
  attempts: NOTIFICATION_PUSH_MAX_ATTEMPTS,
  backoffMs: NOTIFICATION_PUSH_BACKOFF_DELAY_MS,
};

/**
 * Producer side of email (or push) delivery. jobId = delivery id, so queueing the same delivery
 * twice (outbox retry and sweeper) is a no-op. The connection is lazy: a Redis outage fails
 * `enqueue`, not boot.
 */
export class BullMqNotificationQueue
  implements NotificationQueuePort, OnModuleDestroy
{
  readonly available = true;
  private readonly queue: Queue;

  constructor(
    queueRedis: QueueRedisEnv,
    private readonly spec: NotificationQueueSpec = EMAIL_QUEUE_SPEC,
  ) {
    this.queue = new Queue(
      spec.queueName,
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
      this.spec.jobName,
      { deliveryId: job.deliveryId },
      {
        jobId: job.deliveryId,
        delay: Math.max(0, job.delayMs),
        attempts: this.spec.attempts,
        backoff: { type: 'exponential', delay: this.spec.backoffMs },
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

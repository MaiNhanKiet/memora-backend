import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  NOTIFICATION_CONFIG,
  type NotificationConfig,
} from './notification.config';
import {
  NOTIFICATION_MAX_ATTEMPTS,
  NOTIFICATION_PUSH_MAX_ATTEMPTS,
  NOTIFICATION_SWEEP_BATCH_SIZE,
  NOTIFICATION_SWEEP_MIN_AGE_MS,
} from './notification.constants';
import { NOTIFICATION_PUSH_QUEUE_PORT } from './notification-push.port';
import {
  NOTIFICATION_QUEUE_PORT,
  type NotificationQueuePort,
} from './notification-queue.port';
import {
  NOTIFICATION_REPOSITORY,
  type NotificationDeliveryChannel,
  type NotificationRepository,
} from './notification.repository';

/**
 * Safety net for PENDING deliveries (platform.notification_deliveries) whose job was lost after
 * the outbox queued it (Redis restart, flush). Re-adding with the same jobId is a no-op while the
 * job still exists; the worker's PENDING check makes a duplicate run harmless.
 */
@Injectable()
export class SweepPendingNotificationsUseCase {
  private readonly logger = new Logger(SweepPendingNotificationsUseCase.name);

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly repository: NotificationRepository,
    @Inject(NOTIFICATION_QUEUE_PORT)
    private readonly queue: NotificationQueuePort,
    @Inject(NOTIFICATION_PUSH_QUEUE_PORT)
    private readonly pushQueue: NotificationQueuePort,
    @Inject(NOTIFICATION_CONFIG)
    private readonly config: NotificationConfig,
  ) {}

  /** Returns the number of jobs re-added (EMAIL, then PUSH when push is enabled). */
  async execute(now: Date = new Date()): Promise<number> {
    let queued = await this.sweep(
      'EMAIL',
      this.queue,
      NOTIFICATION_MAX_ATTEMPTS,
      now,
    );
    if (this.config.pushEnabled) {
      queued += await this.sweep(
        'PUSH',
        this.pushQueue,
        NOTIFICATION_PUSH_MAX_ATTEMPTS,
        now,
      );
    }
    return queued;
  }

  private async sweep(
    channel: NotificationDeliveryChannel,
    queue: NotificationQueuePort,
    maxAttempts: number,
    now: Date,
  ): Promise<number> {
    const rows = await this.repository.findSweepableDeliveries({
      channel,
      now,
      createdBefore: new Date(now.getTime() - NOTIFICATION_SWEEP_MIN_AGE_MS),
      maxAttempts,
      limit: NOTIFICATION_SWEEP_BATCH_SIZE,
    });
    let queued = 0;
    for (const row of rows) {
      try {
        await queue.enqueue({ deliveryId: row.deliveryId, delayMs: 0 });
        queued += 1;
      } catch (error) {
        this.logger.warn(
          `Sweep could not queue ${channel} delivery ${row.deliveryId}: ${
            error instanceof Error ? error.name : 'unknown error'
          }`,
        );
        break;
      }
    }
    return queued;
  }
}

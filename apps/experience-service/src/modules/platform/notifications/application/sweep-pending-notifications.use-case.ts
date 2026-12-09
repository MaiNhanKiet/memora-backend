import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  NOTIFICATION_MAX_ATTEMPTS,
  NOTIFICATION_SWEEP_BATCH_SIZE,
  NOTIFICATION_SWEEP_MIN_AGE_MS,
} from './notification.constants';
import {
  NOTIFICATION_QUEUE_PORT,
  type NotificationQueuePort,
} from './notification-queue.port';
import {
  NOTIFICATION_REPOSITORY,
  type NotificationRepository,
} from './notification.repository';

/**
 * Safety net for EMAIL deliveries whose job was never queued or was lost (Redis outage,
 * restart). Re-adding with the same jobId is a no-op while the job still exists.
 */
@Injectable()
export class SweepPendingNotificationsUseCase {
  private readonly logger = new Logger(SweepPendingNotificationsUseCase.name);

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly repository: NotificationRepository,
    @Inject(NOTIFICATION_QUEUE_PORT)
    private readonly queue: NotificationQueuePort,
  ) {}

  /** Returns the number of jobs re-added. */
  async execute(now: Date = new Date()): Promise<number> {
    const rows = await this.repository.findSweepableEmailDeliveries({
      now,
      createdBefore: new Date(now.getTime() - NOTIFICATION_SWEEP_MIN_AGE_MS),
      maxAttempts: NOTIFICATION_MAX_ATTEMPTS,
      limit: NOTIFICATION_SWEEP_BATCH_SIZE,
    });
    let queued = 0;
    for (const row of rows) {
      try {
        await this.queue.enqueue({ deliveryId: row.deliveryId, delayMs: 0 });
        queued += 1;
      } catch (error) {
        this.logger.warn(
          `Sweep could not queue email delivery ${row.deliveryId}: ${
            error instanceof Error ? error.name : 'unknown error'
          }`,
        );
        break;
      }
    }
    return queued;
  }
}

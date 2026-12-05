import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueRedisEnv } from '@app/config';
import { NOTIFICATION_SWEEP_INTERVAL_MS } from '../application/notification.constants';
import { SweepPendingNotificationsUseCase } from '../application/sweep-pending-notifications.use-case';

/** Runs the sweeper every 5 minutes. Off when QUEUE_REDIS_* is not configured. */
@Injectable()
export class NotificationSweeperScheduler
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationSweeperScheduler.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly sweeper: SweepPendingNotificationsUseCase,
  ) {}

  onModuleInit(): void {
    if (
      this.config.get<QueueRedisEnv>('experience.knowledgeQueue') === undefined
    ) {
      return;
    }
    this.timer = setInterval(() => {
      void this.tick();
    }, NOTIFICATION_SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  /** Public for tests; never throws. */
  async tick(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      const queued = await this.sweeper.execute();
      if (queued > 0) {
        this.logger.log(`Re-queued ${queued} pending notifications`);
      }
    } catch (error) {
      this.logger.warn(
        `Notification sweep failed: ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
    } finally {
      this.running = false;
    }
  }
}

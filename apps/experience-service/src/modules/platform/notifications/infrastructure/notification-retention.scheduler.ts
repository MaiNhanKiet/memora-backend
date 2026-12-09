import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  NOTIFICATION_RETENTION_FIRST_RUN_MS,
  NOTIFICATION_RETENTION_INTERVAL_MS,
} from '../application/notification.constants';
import { PurgeExpiredNotificationsUseCase } from '../application/purge-expired-notifications.use-case';

/**
 * Daily retention run (decision N6). Several instances may run it at once: deletes are
 * conditional and idempotent. Needs only the database.
 */
@Injectable()
export class NotificationRetentionScheduler
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationRetentionScheduler.name);
  private firstRun: NodeJS.Timeout | undefined;
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(private readonly purge: PurgeExpiredNotificationsUseCase) {}

  onModuleInit(): void {
    this.firstRun = setTimeout(() => {
      void this.tick();
    }, NOTIFICATION_RETENTION_FIRST_RUN_MS);
    this.firstRun.unref();
    this.timer = setInterval(() => {
      void this.tick();
    }, NOTIFICATION_RETENTION_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearTimeout(this.firstRun);
    clearInterval(this.timer);
    this.firstRun = undefined;
    this.timer = undefined;
  }

  /** Public for tests; never throws. */
  async tick(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      const deleted = await this.purge.execute();
      if (deleted > 0) {
        this.logger.log(`Deleted ${deleted} expired notifications`);
      }
    } catch (error) {
      this.logger.warn(
        `Notification retention failed: ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
    } finally {
      this.running = false;
    }
  }
}

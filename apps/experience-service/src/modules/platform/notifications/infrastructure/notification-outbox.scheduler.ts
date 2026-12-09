import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { DispatchNotificationOutboxUseCase } from '../application/dispatch-notification-outbox.use-case';
import {
  OUTBOX_BATCH_SIZE,
  OUTBOX_ERROR_PAUSE_MS,
  OUTBOX_POLL_INTERVAL_MS,
  OUTBOX_PURGE_FIRST_RUN_MS,
  OUTBOX_PURGE_INTERVAL_MS,
  OUTBOX_SUMMARY_INTERVAL_MS,
} from '../application/notification.constants';
import { NotificationOutboxWakeup } from '../application/notification-outbox';

/**
 * Runs the outbox dispatcher continuously on every Experience instance: one claim per second
 * when idle, at once after a local write (wake-up) or while batches are full. Also purges DONE
 * rows hourly and logs a summary (pending / FAILED outbox rows, FAILED deliveries) every 5 minutes.
 * Needs only the database; what each row needs (Redis) is checked by the dispatcher.
 */
@Injectable()
export class NotificationOutboxScheduler
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationOutboxScheduler.name);
  private stopped = true;
  private loop: Promise<void> | undefined;
  private sleeping: { timer: NodeJS.Timeout; resolve: () => void } | undefined;
  private wokenUp = false;
  private failing = false;
  private purgeFirst: NodeJS.Timeout | undefined;
  private purgeTimer: NodeJS.Timeout | undefined;
  private summaryTimer: NodeJS.Timeout | undefined;
  private purging = false;

  constructor(
    private readonly dispatcher: DispatchNotificationOutboxUseCase,
    private readonly wakeup: NotificationOutboxWakeup,
  ) {}

  onModuleInit(): void {
    this.stopped = false;
    this.wakeup.onWake(() => this.wake());
    this.loop = this.run();
    this.purgeFirst = setTimeout(() => {
      void this.purge();
    }, OUTBOX_PURGE_FIRST_RUN_MS);
    this.purgeFirst.unref();
    this.purgeTimer = setInterval(() => {
      void this.purge();
    }, OUTBOX_PURGE_INTERVAL_MS);
    this.purgeTimer.unref();
    this.summaryTimer = setInterval(() => {
      void this.logSummary();
    }, OUTBOX_SUMMARY_INTERVAL_MS);
    this.summaryTimer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    this.wakeup.onWake(undefined);
    clearTimeout(this.purgeFirst);
    clearInterval(this.purgeTimer);
    clearInterval(this.summaryTimer);
    this.wake();
    await this.loop;
  }

  /** Public for tests; never throws. */
  async purge(): Promise<void> {
    if (this.purging) return;
    this.purging = true;
    try {
      const deleted = await this.dispatcher.purgeDone();
      if (deleted > 0) {
        this.logger.log(`Purged ${deleted} DONE notification outbox rows`);
      }
    } catch (error) {
      this.logger.warn(`Outbox purge failed: ${errorName(error)}`);
    } finally {
      this.purging = false;
    }
  }

  /** Public for tests; never throws. */
  async logSummary(): Promise<void> {
    try {
      const { pending, failed, failedDeliveries } =
        await this.dispatcher.summary();
      const line = `Notification outbox: pending=${pending} failed=${failed}; FAILED deliveries (24 h)=${failedDeliveries}`;
      if (failed > 0 || failedDeliveries > 0) {
        this.logger.warn(line);
      } else {
        this.logger.log(line);
      }
    } catch (error) {
      this.logger.warn(`Outbox summary failed: ${errorName(error)}`);
    }
  }

  private async run(): Promise<void> {
    while (!this.stopped) {
      let pauseMs = OUTBOX_POLL_INTERVAL_MS;
      try {
        const claimed = await this.dispatcher.runOnce();
        if (this.failing) {
          this.logger.log('Outbox dispatcher recovered');
          this.failing = false;
        }
        if (claimed >= OUTBOX_BATCH_SIZE) pauseMs = 0;
      } catch (error) {
        if (!this.failing) {
          this.logger.warn(`Outbox claim failed: ${errorName(error)}`);
          this.failing = true;
        }
        pauseMs = OUTBOX_ERROR_PAUSE_MS;
      }
      if (!this.stopped && pauseMs > 0) {
        await this.sleep(pauseMs);
      }
    }
  }

  private sleep(ms: number): Promise<void> {
    if (this.wokenUp) {
      this.wokenUp = false;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.sleeping = undefined;
        resolve();
      }, ms);
      timer.unref();
      this.sleeping = { timer, resolve };
    });
  }

  private wake(): void {
    const sleeping = this.sleeping;
    if (sleeping === undefined) {
      // A run is in progress: skip the next pause instead.
      this.wokenUp = true;
      return;
    }
    this.sleeping = undefined;
    clearTimeout(sleeping.timer);
    sleeping.resolve();
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error';
}

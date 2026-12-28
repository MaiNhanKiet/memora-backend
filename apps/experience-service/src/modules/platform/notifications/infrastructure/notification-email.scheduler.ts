import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { NotificationEmailWakeup } from '../application/notification-email.queue';
import { SendPendingEmailsUseCase } from '../application/send-pending-emails.use-case';

const TICK_MS = 15_000;

/** Runs the email job every 15 seconds, and at once after a new notice. One run at a time. */
@Injectable()
export class NotificationEmailScheduler
  implements NotificationEmailWakeup, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationEmailScheduler.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;
  private wakeAfterRun = false;
  private stopped = false;

  constructor(private readonly emails: SendPendingEmailsUseCase) {}

  onModuleInit(): void {
    this.schedule(0);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  wake(): void {
    if (this.running === undefined) {
      this.schedule(0);
    } else {
      this.wakeAfterRun = true;
    }
  }

  private schedule(delayMs: number): void {
    clearTimeout(this.timer);
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.running = this.tick();
    }, delayMs);
    this.timer.unref();
  }

  private async tick(): Promise<void> {
    try {
      await this.emails.run();
    } catch (error: unknown) {
      this.logger.error(
        `Notification email run failed (${error instanceof Error ? error.name : 'unknown'})`,
      );
    }
    this.running = undefined;
    const delay = this.wakeAfterRun ? 0 : TICK_MS;
    this.wakeAfterRun = false;
    this.schedule(delay);
  }
}

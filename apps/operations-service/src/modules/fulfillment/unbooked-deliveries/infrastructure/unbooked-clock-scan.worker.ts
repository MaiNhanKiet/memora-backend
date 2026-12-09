import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { UnbookedDeliveryUseCases } from '../application/unbooked-delivery.use-cases';

/** Daily scan at 08:00 Vietnam time (01:00 UTC), plus one run shortly after start-up. */
const DAILY_RUN_UTC_HOUR = 1;
const STARTUP_DELAY_MS = 60_000;

export function nextDailyRun(now: Date): Date {
  const next = new Date(now);
  next.setUTCHours(DAILY_RUN_UTC_HOUR, 0, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

/**
 * B11: runs the 30-day clock scan (backfill, then escalation). Idempotent and safe on several
 * instances: the backfill holds an advisory lock and each order is flagged once. While
 * OPERATIONS_UNBOOKED_CLOCK_ENABLED is false the scan writes and sends nothing.
 */
@Injectable()
export class UnbookedClockScanWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(UnbookedClockScanWorker.name);
  private timer?: NodeJS.Timeout;
  private stopped = false;

  constructor(private readonly deliveries: UnbookedDeliveryUseCases) {}

  onApplicationBootstrap() {
    this.schedule(STARTUP_DELAY_MS);
  }

  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule(delay: number) {
    if (!this.stopped)
      this.timer = setTimeout(() => void this.run(), delay).unref();
  }

  private async run() {
    try {
      const summary = await this.deliveries.scan(new Date());
      if (summary)
        this.logger.log(
          `Unbooked delivery clock scan: ${summary.created} backfilled, ${summary.flagged} flagged by backfill, ${summary.escalated} escalated`,
        );
    } catch (error: unknown) {
      this.logger.error('Unbooked delivery clock scan failed', {
        errorType: error instanceof Error ? error.name : 'unknown',
      });
    } finally {
      const now = new Date();
      this.schedule(nextDailyRun(now).getTime() - now.getTime());
    }
  }
}

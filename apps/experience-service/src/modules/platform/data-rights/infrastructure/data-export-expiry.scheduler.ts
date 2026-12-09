import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { DeleteExpiredExportsUseCase } from '../application/delete-expired-exports.use-case';
import { DATA_EXPORT_EXPIRY_INTERVAL_MS } from '../data-rights.constants';

/**
 * Runs the export-archive expiry every hour (same in-process timer pattern as the notification
 * sweeper). Every instance may run it: the per-request row lock and the idempotent delete keep
 * concurrent runs safe.
 */
@Injectable()
export class DataExportExpiryScheduler
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(DataExportExpiryScheduler.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(private readonly expiry: DeleteExpiredExportsUseCase) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.tick();
    }, DATA_EXPORT_EXPIRY_INTERVAL_MS);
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
    if (this.running) return;
    this.running = true;
    try {
      const { due, deleted } = await this.expiry.run(new Date());
      if (due > 0)
        this.logger.log(`Export archives: ${due} due, ${deleted} deleted`);
    } catch (error: unknown) {
      this.logger.warn(
        `Export archive expiry failed: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
    } finally {
      this.running = false;
    }
  }
}

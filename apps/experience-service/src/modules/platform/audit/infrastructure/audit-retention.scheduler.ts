import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { PurgeExpiredAuditLogsUseCase } from '../application/purge-expired-audit-logs.use-case';
import {
  AUDIT_RETENTION_FIRST_RUN_DELAY_MS,
  AUDIT_RETENTION_INTERVAL_MS,
} from '../audit.constants';

/**
 * Runs the audit retention purge once a few minutes after boot, then every 24 hours (same
 * in-process timer pattern as the export expiry). Every instance may run it: the delete is
 * idempotent and batched, so concurrent runs only share the work.
 */
@Injectable()
export class AuditRetentionScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuditRetentionScheduler.name);
  private firstRun: NodeJS.Timeout | undefined;
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(private readonly purge: PurgeExpiredAuditLogsUseCase) {}

  onModuleInit(): void {
    this.firstRun = setTimeout(() => {
      void this.tick();
    }, AUDIT_RETENTION_FIRST_RUN_DELAY_MS);
    this.firstRun.unref();
    this.timer = setInterval(() => {
      void this.tick();
    }, AUDIT_RETENTION_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.firstRun !== undefined) clearTimeout(this.firstRun);
    if (this.timer !== undefined) clearInterval(this.timer);
    this.firstRun = undefined;
    this.timer = undefined;
  }

  /** Public for tests; never throws. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { retentionDays, deleted } = await this.purge.run(new Date());
      if (deleted > 0)
        this.logger.log(
          `Audit retention: ${deleted} rows older than ${retentionDays} days deleted`,
        );
    } catch (error: unknown) {
      this.logger.warn(
        `Audit retention purge failed: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
    } finally {
      this.running = false;
    }
  }
}

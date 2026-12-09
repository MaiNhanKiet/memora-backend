import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AUDIT_LOG_RETENTION_DEFAULT_DAYS,
  AUDIT_LOG_RETENTION_MAX_DAYS,
  AUDIT_LOG_RETENTION_MIN_DAYS,
  AUDIT_RETENTION_BATCH_SIZE,
  AUDIT_RETENTION_MAX_BATCHES_PER_RUN,
} from '../audit.constants';
import {
  AUDIT_RETENTION_POLICY,
  type AuditRetentionPolicyPort,
} from './audit-retention.port';
import { AUDIT_REPOSITORY, type AuditRepository } from './audit.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Valid retention from any source; a broken source falls back to the default. */
export function clampRetentionDays(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return AUDIT_LOG_RETENTION_DEFAULT_DAYS;
  }
  return Math.min(
    AUDIT_LOG_RETENTION_MAX_DAYS,
    Math.max(AUDIT_LOG_RETENTION_MIN_DAYS, Math.floor(value)),
  );
}

/**
 * Plan B3: deletes audit rows older than the retention, in bounded batches (oldest first) so
 * one run never holds a long lock. Audit rows are not erased by data-rights requests.
 */
@Injectable()
export class PurgeExpiredAuditLogsUseCase {
  private readonly logger = new Logger(PurgeExpiredAuditLogsUseCase.name);

  constructor(
    @Inject(AUDIT_REPOSITORY)
    private readonly auditRepository: AuditRepository,
    @Inject(AUDIT_RETENTION_POLICY)
    private readonly retention: AuditRetentionPolicyPort,
  ) {}

  async run(now: Date): Promise<{ retentionDays: number; deleted: number }> {
    const retentionDays = await this.readRetentionDays();
    const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);
    let deleted = 0;
    for (let batch = 0; batch < AUDIT_RETENTION_MAX_BATCHES_PER_RUN; batch++) {
      const count = await this.auditRepository.deleteCreatedBefore(
        cutoff,
        AUDIT_RETENTION_BATCH_SIZE,
      );
      deleted += count;
      if (count < AUDIT_RETENTION_BATCH_SIZE) break;
    }
    return { retentionDays, deleted };
  }

  private async readRetentionDays(): Promise<number> {
    try {
      return clampRetentionDays(await this.retention.retentionDays());
    } catch (error: unknown) {
      this.logger.warn(
        `Audit retention unreadable, using ${AUDIT_LOG_RETENTION_DEFAULT_DAYS} days: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
      return AUDIT_LOG_RETENTION_DEFAULT_DAYS;
    }
  }
}

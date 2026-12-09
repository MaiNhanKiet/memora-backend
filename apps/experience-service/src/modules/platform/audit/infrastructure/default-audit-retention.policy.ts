import { Injectable } from '@nestjs/common';
import type { AuditRetentionPolicyPort } from '../application/audit-retention.port';
import { AUDIT_LOG_RETENTION_DEFAULT_DAYS } from '../audit.constants';

/** Registry default of `AUDIT_LOG_RETENTION_DAYS` until the central configuration is wired. */
@Injectable()
export class DefaultAuditRetentionPolicy implements AuditRetentionPolicyPort {
  retentionDays(): Promise<number> {
    return Promise.resolve(AUDIT_LOG_RETENTION_DEFAULT_DAYS);
  }
}

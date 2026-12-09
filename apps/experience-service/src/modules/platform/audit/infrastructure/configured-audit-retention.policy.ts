import { Injectable } from '@nestjs/common';
import type { AuditRetentionPolicyPort } from '../application/audit-retention.port';
import { SystemConfigurationValueReader } from '../../configurations/application/system-configuration-value.reader';

/** `AUDIT_LOG_RETENTION_DAYS` of the central configuration (registry default 365). */
@Injectable()
export class ConfiguredAuditRetentionPolicy implements AuditRetentionPolicyPort {
  constructor(
    private readonly configurations: SystemConfigurationValueReader,
  ) {}

  retentionDays(): Promise<number> {
    return this.configurations.value('AUDIT_LOG_RETENTION_DAYS');
  }
}

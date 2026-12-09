import { Injectable } from '@nestjs/common';
import type { NotificationRetentionPolicyPort } from '../application/notification-retention.port';
import { SystemConfigurationValueReader } from '../../configurations/application/system-configuration-value.reader';

/** `NOTIFICATION_RETENTION_DAYS` of the central configuration (registry default 180). */
@Injectable()
export class ConfiguredNotificationRetentionPolicy implements NotificationRetentionPolicyPort {
  constructor(
    private readonly configurations: SystemConfigurationValueReader,
  ) {}

  retentionDays(): Promise<number> {
    return this.configurations.value('NOTIFICATION_RETENTION_DAYS');
  }
}

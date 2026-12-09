import {
  NOTIFICATION_RETENTION_DEFAULT_DAYS,
  type NotificationRetentionPolicyPort,
} from '../application/notification-retention.port';

/**
 * Fixed 180 days until the central configuration key NOTIFICATION_RETENTION_DAYS
 * (platform.system_configurations) is wired behind NOTIFICATION_RETENTION_POLICY.
 */
export class DefaultNotificationRetentionPolicy implements NotificationRetentionPolicyPort {
  retentionDays(): Promise<number> {
    return Promise.resolve(NOTIFICATION_RETENTION_DEFAULT_DAYS);
  }
}

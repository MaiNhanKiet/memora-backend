import { Inject, Injectable } from '@nestjs/common';
import {
  NOTIFICATION_RETENTION_BATCH_SIZE,
  NOTIFICATION_RETENTION_MAX_BATCHES,
} from './notification.constants';
import {
  NOTIFICATION_REPOSITORY,
  type NotificationRepository,
} from './notification.repository';
import {
  clampRetentionDays,
  NOTIFICATION_RETENTION_POLICY,
  type NotificationRetentionPolicyPort,
} from './notification-retention.port';

const MS_PER_DAY = 86_400_000;

/**
 * Retention (decision N6): deletes notifications older than the retention period in small
 * batches. A notification with a PENDING delivery is kept until the delivery settles.
 */
@Injectable()
export class PurgeExpiredNotificationsUseCase {
  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly repository: NotificationRepository,
    @Inject(NOTIFICATION_RETENTION_POLICY)
    private readonly policy: NotificationRetentionPolicyPort,
  ) {}

  /** Returns the number of notifications deleted by this run. */
  async execute(now: Date = new Date()): Promise<number> {
    const days = clampRetentionDays(await this.policy.retentionDays());
    const cutoff = new Date(now.getTime() - days * MS_PER_DAY);
    let deleted = 0;
    for (let batch = 0; batch < NOTIFICATION_RETENTION_MAX_BATCHES; batch++) {
      const count = await this.repository.deleteExpired(
        cutoff,
        NOTIFICATION_RETENTION_BATCH_SIZE,
      );
      deleted += count;
      if (count < NOTIFICATION_RETENTION_BATCH_SIZE) {
        break;
      }
    }
    return deleted;
  }
}

import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  NOTIFICATION_CONFIG,
  type NotificationConfig,
} from './notification.config';
import {
  NotificationFailureReason,
  OUTBOX_BATCH_SIZE,
  OUTBOX_DONE_RETENTION_MS,
  OUTBOX_LEASE_MS,
  OUTBOX_MAX_ATTEMPTS,
  OUTBOX_PURGE_BATCH_SIZE,
  OUTBOX_PURGE_MAX_BATCHES,
  OUTBOX_ROW_TIMEOUT_MS,
  OUTBOX_SUMMARY_WINDOW_MS,
} from './notification.constants';
import {
  NOTIFICATION_OUTBOX_REPOSITORY,
  outboxBackoffMs,
  parseOutboxRow,
  type ClaimedOutboxRow,
  type NotificationOutboxEntry,
  type NotificationOutboxKind,
  type NotificationOutboxRepository,
  type NotificationOutboxSummary,
} from './notification-outbox';
import { NOTIFICATION_PUSH_QUEUE_PORT } from './notification-push.port';
import {
  NOTIFICATION_QUEUE_PORT,
  type NotificationQueuePort,
} from './notification-queue.port';
import {
  NOTIFICATION_REALTIME_PUBLISHER,
  type NotificationRealtimePublisherPort,
} from './notification-realtime.port';
import {
  NOTIFICATION_REPOSITORY,
  type NotificationRepository,
} from './notification.repository';

class OutboxRowTimeoutError extends Error {
  constructor() {
    super('Outbox row timed out');
    this.name = 'OutboxRowTimeoutError';
  }
}

/**
 * Transactional outbox dispatcher (plan section 8). Each run claims a batch with a lease (safe
 * with several Experience instances), performs every row independently, then marks it DONE or
 * schedules a retry with a growing delay; after 10 attempts the row is FAILED with a warning.
 * Publishing twice is harmless (signals are hints) and queueing twice is a no-op (jobId =
 * delivery id), so a lease that expires mid-row never duplicates a send.
 */
@Injectable()
export class DispatchNotificationOutboxUseCase {
  private readonly logger = new Logger(DispatchNotificationOutboxUseCase.name);
  /** Lease owner of this process (hostname:pid:random, at most 100 chars). */
  readonly workerId = `${hostname().slice(0, 60)}:${process.pid}:${randomUUID().slice(0, 8)}`;

  constructor(
    @Inject(NOTIFICATION_OUTBOX_REPOSITORY)
    private readonly outbox: NotificationOutboxRepository,
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly notifications: NotificationRepository,
    @Inject(NOTIFICATION_REALTIME_PUBLISHER)
    private readonly publisher: NotificationRealtimePublisherPort,
    @Inject(NOTIFICATION_QUEUE_PORT)
    private readonly emailQueue: NotificationQueuePort,
    @Inject(NOTIFICATION_PUSH_QUEUE_PORT)
    private readonly pushQueue: NotificationQueuePort,
    @Inject(NOTIFICATION_CONFIG)
    private readonly config: NotificationConfig,
  ) {}

  /**
   * Claims and performs one batch. Returns the number of rows claimed (a full batch means more
   * rows may be due). Never throws for a row; a failed claim (database) propagates.
   */
  async runOnce(): Promise<number> {
    const rows = await this.outbox.claim({
      workerId: this.workerId,
      leaseMs: OUTBOX_LEASE_MS,
      limit: OUTBOX_BATCH_SIZE,
      kinds: this.claimableKinds(),
    });
    await Promise.all(rows.map((row) => this.dispatch(row)));
    return rows.length;
  }

  /** Deletes DONE rows older than 7 days in batches. Returns the number deleted. */
  async purgeDone(now: Date = new Date()): Promise<number> {
    const before = new Date(now.getTime() - OUTBOX_DONE_RETENTION_MS);
    let deleted = 0;
    for (let batch = 0; batch < OUTBOX_PURGE_MAX_BATCHES; batch++) {
      const count = await this.outbox.purgeDone(
        before,
        OUTBOX_PURGE_BATCH_SIZE,
      );
      deleted += count;
      if (count < OUTBOX_PURGE_BATCH_SIZE) break;
    }
    return deleted;
  }

  summary(now: Date = new Date()): Promise<NotificationOutboxSummary> {
    return this.outbox.summary(
      new Date(now.getTime() - OUTBOX_SUMMARY_WINDOW_MS),
    );
  }

  /**
   * Without QUEUE_REDIS_* the email rows stay PENDING until a queue is configured; realtime rows
   * are settled (dropped, as before the outbox) and push rows are skipped (push needs Redis).
   */
  private claimableKinds(): NotificationOutboxKind[] {
    const kinds: NotificationOutboxKind[] = [
      'PUBLISH_CREATED',
      'PUBLISH_STATE',
    ];
    if (this.emailQueue.available) kinds.push('ENQUEUE_EMAIL');
    if (!this.config.pushEnabled || this.pushQueue.available) {
      kinds.push('ENQUEUE_PUSH');
    }
    return kinds;
  }

  private async dispatch(row: ClaimedOutboxRow): Promise<void> {
    const entry = parseOutboxRow(row);
    const label = `Outbox ${row.id} ${row.kind} (notification ${row.notificationId ?? '-'})`;
    try {
      if (entry === undefined) {
        await this.outbox.fail(row.id, this.workerId, {
          attempts: row.attempts + 1,
          error: 'INVALID_PAYLOAD',
        });
        this.logger.warn(`${label} FAILED: invalid payload`);
        return;
      }
      try {
        await withTimeout(this.perform(entry), OUTBOX_ROW_TIMEOUT_MS);
      } catch (error) {
        await this.retryOrFail(row, label, errorCode(error));
        return;
      }
      await this.outbox.complete(row.id, this.workerId, new Date());
    } catch (error) {
      // Database trouble while settling: the lease ends and the row is claimed again.
      this.logger.warn(`${label} not settled: ${errorCode(error)}`);
    }
  }

  private async perform(entry: NotificationOutboxEntry): Promise<void> {
    switch (entry.kind) {
      case 'PUBLISH_CREATED':
      case 'PUBLISH_STATE':
        if (this.publisher.available) {
          await this.publisher.publish(entry.message);
        }
        return;
      case 'ENQUEUE_EMAIL':
        await this.emailQueue.enqueue({
          deliveryId: entry.deliveryId,
          delayMs: entry.dueAt.getTime() - Date.now(),
        });
        return;
      case 'ENQUEUE_PUSH':
        if (!this.config.pushEnabled) {
          await this.notifications.markDeliverySkipped(
            entry.deliveryId,
            NotificationFailureReason.PUSH_DISABLED,
          );
          return;
        }
        await this.pushQueue.enqueue({
          deliveryId: entry.deliveryId,
          delayMs: entry.dueAt.getTime() - Date.now(),
        });
        return;
    }
  }

  private async retryOrFail(
    row: ClaimedOutboxRow,
    label: string,
    error: string,
  ): Promise<void> {
    const attempts = row.attempts + 1;
    if (attempts >= OUTBOX_MAX_ATTEMPTS) {
      await this.outbox.fail(row.id, this.workerId, { attempts, error });
      this.logger.warn(
        `${label} FAILED after ${attempts} attempts: ${error}. Reprocess with npm run experience:notification-outbox:retry-failed`,
      );
      return;
    }
    const delayMs = outboxBackoffMs(attempts);
    await this.outbox.retryLater(row.id, this.workerId, {
      attempts,
      availableAt: new Date(Date.now() + delayMs),
      error,
    });
    this.logger.warn(
      `${label} attempt ${attempts} failed: ${error}; retry in ${Math.round(delayMs / 1000)} s`,
    );
  }
}

/** Short error code for logs and last_error: the error name, never message or payload. */
function errorCode(error: unknown): string {
  return (error instanceof Error ? error.name : 'UnknownError').slice(0, 100);
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new OutboxRowTimeoutError()), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

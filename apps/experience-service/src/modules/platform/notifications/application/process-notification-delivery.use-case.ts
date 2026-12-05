import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  NOTIFICATION_EMAIL_SENDER_PORT,
  type NotificationEmailSenderPort,
} from './email-sender.port';
import {
  NOTIFICATION_MAX_ATTEMPTS,
  NotificationFailureReason,
} from './notification.constants';
import {
  NOTIFICATION_REPOSITORY,
  type NotificationRepository,
} from './notification.repository';

export type NotificationDeliveryOutcome =
  /** Email accepted by the provider; row is SENT. */
  | { readonly kind: 'SENT' }
  /** Row missing or no longer PENDING: nothing to do. */
  | { readonly kind: 'SKIPPED' }
  /** Permanent failure recorded on the row. The job must not retry. */
  | { readonly kind: 'FAILED'; readonly reason: string };

/**
 * Delivery of one notification. A send error is rethrown (BullMQ retries with backoff) until
 * the final attempt, which records FAILED. Every transition is conditional on PENDING.
 */
@Injectable()
export class ProcessNotificationDeliveryUseCase {
  private readonly logger = new Logger(ProcessNotificationDeliveryUseCase.name);

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly repository: NotificationRepository,
    @Inject(NOTIFICATION_EMAIL_SENDER_PORT)
    private readonly sender: NotificationEmailSenderPort,
  ) {}

  async execute(
    notificationId: string,
    isFinalJobAttempt: boolean,
    now: Date = new Date(),
  ): Promise<NotificationDeliveryOutcome> {
    const record = await this.repository.claimAttempt(notificationId);
    if (record === undefined) {
      return { kind: 'SKIPPED' };
    }
    if (!this.sender.configured) {
      return this.fail(
        notificationId,
        NotificationFailureReason.EMAIL_NOT_CONFIGURED,
      );
    }
    if (record.recipientEmail === null) {
      return this.fail(
        notificationId,
        NotificationFailureReason.RECIPIENT_EMAIL_MISSING,
      );
    }

    try {
      await this.sender.send({
        to: record.recipientEmail,
        subject: record.title,
        text: record.body,
        idempotencyKey: notificationId,
      });
    } catch (error) {
      const isFinal =
        isFinalJobAttempt || record.attemptCount >= NOTIFICATION_MAX_ATTEMPTS;
      this.logger.warn(
        `Notification ${notificationId} send failed (attempt ${record.attemptCount}): ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
      if (isFinal) {
        return this.fail(
          notificationId,
          NotificationFailureReason.EMAIL_SEND_FAILED,
        );
      }
      throw error;
    }

    await this.repository.markSent(notificationId, now);
    return { kind: 'SENT' };
  }

  private async fail(
    notificationId: string,
    reason: string,
  ): Promise<NotificationDeliveryOutcome> {
    await this.repository.markFailed(notificationId, reason);
    this.logger.warn(`Notification ${notificationId} failed: ${reason}`);
    return { kind: 'FAILED', reason };
  }
}

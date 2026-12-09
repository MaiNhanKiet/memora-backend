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
  /** Email accepted by the provider; delivery is SENT. */
  | { readonly kind: 'SENT' }
  /** Delivery missing or no longer PENDING: nothing to do. */
  | { readonly kind: 'SKIPPED' }
  /** Permanent failure recorded on the delivery. The job must not retry. */
  | { readonly kind: 'FAILED'; readonly reason: string };

/**
 * One EMAIL delivery attempt. A send error is rethrown (BullMQ retries with backoff) until the
 * final attempt, which records FAILED. Every transition is conditional on PENDING.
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

  /** Job queued before notification_deliveries existed: its data is the notification id. */
  async executeForNotification(
    notificationId: string,
    isFinalJobAttempt: boolean,
    now: Date = new Date(),
  ): Promise<NotificationDeliveryOutcome> {
    const deliveryId =
      await this.repository.findEmailDeliveryId(notificationId);
    if (deliveryId === undefined) {
      return { kind: 'SKIPPED' };
    }
    return this.execute(deliveryId, isFinalJobAttempt, now);
  }

  async execute(
    deliveryId: string,
    isFinalJobAttempt: boolean,
    now: Date = new Date(),
  ): Promise<NotificationDeliveryOutcome> {
    const claimed = await this.repository.claimEmailAttempt(deliveryId);
    if (claimed === undefined) {
      return { kind: 'SKIPPED' };
    }
    if (!this.sender.configured) {
      return this.fail(
        deliveryId,
        NotificationFailureReason.EMAIL_NOT_CONFIGURED,
      );
    }
    if (claimed.recipientEmail === null) {
      return this.fail(
        deliveryId,
        NotificationFailureReason.RECIPIENT_EMAIL_MISSING,
      );
    }

    try {
      await this.sender.send({
        to: claimed.recipientEmail,
        subject: claimed.title,
        text: claimed.body,
        // Unchanged: the notification id, so the provider de-duplicates a retried send.
        idempotencyKey: claimed.notificationId,
      });
    } catch (error) {
      const isFinal =
        isFinalJobAttempt || claimed.attemptCount >= NOTIFICATION_MAX_ATTEMPTS;
      this.logger.warn(
        `Email delivery ${deliveryId} send failed (attempt ${claimed.attemptCount}): ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
      if (isFinal) {
        return this.fail(
          deliveryId,
          NotificationFailureReason.EMAIL_SEND_FAILED,
        );
      }
      throw error;
    }

    await this.repository.markDeliverySent(deliveryId, now);
    return { kind: 'SENT' };
  }

  private async fail(
    deliveryId: string,
    reason: string,
  ): Promise<NotificationDeliveryOutcome> {
    await this.repository.markDeliveryFailed(deliveryId, reason);
    this.logger.warn(`Email delivery ${deliveryId} failed: ${reason}`);
    return { kind: 'FAILED', reason };
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  NOTIFICATION_PUSH_BODY_MAX_LENGTH,
  NOTIFICATION_PUSH_MAX_ATTEMPTS,
  NotificationFailureReason,
} from './notification.constants';
import {
  NOTIFICATION_PUSH_SENDER_PORT,
  PushSendError,
  type PushMessage,
  type PushSenderPort,
} from './notification-push.port';
import {
  NOTIFICATION_REPOSITORY,
  type ClaimedPushDelivery,
  type NotificationRepository,
} from './notification.repository';
import type { NotificationDeliveryOutcome } from './process-notification-delivery.use-case';

/**
 * One PUSH delivery attempt (one device). Token errors deactivate the device and skip the
 * delivery; transient errors are rethrown for the BullMQ retry until the final attempt, which
 * records FAILED. Every transition is conditional on PENDING, so a repeated job is a no-op.
 */
@Injectable()
export class ProcessPushDeliveryUseCase {
  private readonly logger = new Logger(ProcessPushDeliveryUseCase.name);

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly repository: NotificationRepository,
    @Inject(NOTIFICATION_PUSH_SENDER_PORT)
    private readonly sender: PushSenderPort,
  ) {}

  async execute(
    deliveryId: string,
    isFinalJobAttempt: boolean,
    now: Date = new Date(),
  ): Promise<NotificationDeliveryOutcome> {
    const claimed = await this.repository.claimPushAttempt(deliveryId);
    if (claimed === undefined) {
      return { kind: 'SKIPPED' };
    }
    const skipReason = this.skipReason(claimed);
    if (skipReason !== undefined) {
      await this.repository.markDeliverySkipped(deliveryId, skipReason);
      return { kind: 'SKIPPED' };
    }
    const device = claimed.device;
    if (device === undefined) {
      return { kind: 'SKIPPED' };
    }

    let messageId: string;
    try {
      ({ messageId } = await this.sender.send(
        buildPushMessage(claimed, device.fcmToken),
      ));
    } catch (error) {
      const failure =
        error instanceof PushSendError
          ? error
          : new PushSendError(
              'TRANSIENT',
              error instanceof Error ? error.name : 'unknown-error',
            );
      this.logger.warn(
        `Push delivery ${deliveryId} (notification ${claimed.notificationId}) failed on attempt ${claimed.attemptCount}: ${failure.kind} ${failure.code}`,
      );
      if (failure.kind === 'TOKEN_INVALID') {
        await this.repository.deactivatePushDevice(
          device.id,
          device.fcmToken,
          now,
        );
        await this.repository.markDeliverySkipped(
          deliveryId,
          NotificationFailureReason.PUSH_TOKEN_INVALID,
        );
        return { kind: 'SKIPPED' };
      }
      const isFinal =
        isFinalJobAttempt ||
        claimed.attemptCount >= NOTIFICATION_PUSH_MAX_ATTEMPTS;
      if (failure.kind === 'PERMANENT' || isFinal) {
        const reason = `${NotificationFailureReason.PUSH_SEND_FAILED}:${failure.code}`;
        await this.repository.markDeliveryFailed(deliveryId, reason);
        return { kind: 'FAILED', reason };
      }
      throw failure;
    }

    await this.repository.markDeliverySent(deliveryId, now, messageId);
    return { kind: 'SENT' };
  }

  /** Reasons not to send at all: push off, device gone/inactive/moved, notification deleted. */
  private skipReason(claimed: ClaimedPushDelivery): string | undefined {
    if (!this.sender.configured) {
      return NotificationFailureReason.PUSH_DISABLED;
    }
    if (claimed.notificationDeleted) {
      return NotificationFailureReason.PUSH_NOTIFICATION_DELETED;
    }
    const device = claimed.device;
    if (device === undefined || !device.active) {
      return NotificationFailureReason.PUSH_DEVICE_INACTIVE;
    }
    // The installation may have moved to another account since the delivery was created.
    const ownsDevice =
      (claimed.recipientUserId !== undefined &&
        device.userId === claimed.recipientUserId) ||
      (claimed.recipientCustomerIdentityId !== undefined &&
        device.customerIdentityId === claimed.recipientCustomerIdentityId);
    return ownsDevice
      ? undefined
      : NotificationFailureReason.PUSH_DEVICE_REASSIGNED;
  }
}

/** notification { title, body } + data { notificationId, type, referenceType, referenceId }. */
export function buildPushMessage(
  claimed: ClaimedPushDelivery,
  token: string,
): PushMessage {
  const body =
    claimed.body.length > NOTIFICATION_PUSH_BODY_MAX_LENGTH
      ? `${claimed.body.slice(0, NOTIFICATION_PUSH_BODY_MAX_LENGTH - 1)}…`
      : claimed.body;
  return {
    token,
    title: claimed.title,
    body,
    data: {
      notificationId: claimed.notificationId,
      type: claimed.notificationType,
      ...(claimed.referenceType !== undefined && {
        referenceType: claimed.referenceType,
      }),
      ...(claimed.referenceId !== undefined && {
        referenceId: claimed.referenceId,
      }),
    },
  };
}

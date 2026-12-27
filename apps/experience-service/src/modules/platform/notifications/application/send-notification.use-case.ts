import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  EnqueueNotificationRequest,
  EnqueueNotificationResponse,
  GetNotificationDeliveryStatusRequest,
  NotificationDeliveryStatus,
} from '@app/contracts';
import {
  InvalidNotificationError,
  NOTIFICATION_REASONS,
  parseNotificationRequest,
} from '../domain/notification-request';
import { InboxSignals } from './inbox-signals';
import {
  NOTIFICATION_EMAIL_WAKEUP,
  type NotificationEmailWakeup,
} from './notification-email.queue';
import {
  NOTIFICATION_RECIPIENTS,
  type NotificationRecipients,
} from './notification-recipients.port';
import {
  NOTIFICATION_REPOSITORY,
  NotificationEventKeyConflictError,
  NotificationRecipientNotFoundError,
  type NotificationRepository,
} from './notification.repository';

/** Turns one event into one notice per person. Safe to repeat with the same event key. */
@Injectable()
export class SendNotificationUseCase {
  private readonly logger = new Logger(SendNotificationUseCase.name);

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly notifications: NotificationRepository,
    @Inject(NOTIFICATION_RECIPIENTS)
    private readonly recipients: NotificationRecipients,
    private readonly signals: InboxSignals,
    @Inject(NOTIFICATION_EMAIL_WAKEUP)
    private readonly emails: NotificationEmailWakeup,
  ) {}

  async execute(
    request: EnqueueNotificationRequest,
  ): Promise<EnqueueNotificationResponse> {
    const { recipient, draft } = parseRequest(request);
    const userIds =
      'userId' in recipient
        ? [recipient.userId]
        : await this.recipients.activeUserIdsByRole(recipient.roleCode);
    if (userIds.length === 0) {
      this.logger.warn(
        `Notification ${draft.notificationType} has no active recipient`,
      );
      return { notificationIds: [], createdCount: 0 };
    }

    const { ids, created } = await this.notifications
      .create(draft, userIds, new Date())
      .catch((error: unknown) => {
        throw toHttpError(error);
      });
    for (const notice of created) this.signals.created(notice);
    if (created.length > 0 && draft.emailStatus === 'PENDING') {
      this.emails.wake();
    }
    return { notificationIds: [...ids], createdCount: created.length };
  }

  async deliveryStatus(
    request: GetNotificationDeliveryStatusRequest,
  ): Promise<NotificationDeliveryStatus> {
    const notice = isUUID(request.notificationId)
      ? await this.notifications.find(request.notificationId.toLowerCase())
      : undefined;
    if (notice === undefined) {
      throw new NotFoundException(NOTIFICATION_REASONS.NOT_FOUND);
    }
    const reached =
      notice.emailStatus === 'SENT' || notice.emailStatus === 'NONE';
    return {
      status: notice.emailStatus,
      ...(reached && { sentAt: notice.createdAt.toISOString() }),
    };
  }
}

function parseRequest(request: EnqueueNotificationRequest) {
  try {
    return parseNotificationRequest(request);
  } catch (error: unknown) {
    if (error instanceof InvalidNotificationError) {
      throw new BadRequestException(error.reason);
    }
    throw error;
  }
}

function toHttpError(error: unknown): unknown {
  if (error instanceof NotificationEventKeyConflictError) {
    return new ConflictException(NOTIFICATION_REASONS.EVENT_KEY_CONFLICT);
  }
  if (error instanceof NotificationRecipientNotFoundError) {
    return new NotFoundException(NOTIFICATION_REASONS.RECIPIENT_NOT_FOUND);
  }
  return error;
}

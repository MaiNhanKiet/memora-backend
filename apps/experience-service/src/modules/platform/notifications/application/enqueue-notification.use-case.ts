import { randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type {
  EnqueueNotificationRequest,
  EnqueueNotificationResponse,
  GetNotificationDeliveryStatusRequest,
} from '@app/contracts';
import {
  NotificationDomainError,
  NotificationReason,
} from '../domain/notification-domain.error';
import {
  buildNavigationData,
  isEmailDelivered,
  isInboxVisible,
} from '../domain/notification-inbox-policy';
import { renderNotification } from '../domain/notification-templates';
import { validateEnqueueRequest } from '../domain/notification-validation';
import {
  NOTIFICATION_CONFIG,
  type NotificationConfig,
} from './notification.config';
import { notificationErrors } from './notification.errors';
import {
  NOTIFICATION_QUEUE_PORT,
  type NotificationQueuePort,
} from './notification-queue.port';
import { NotificationRealtimeSignals } from './notification-realtime-signals';
import {
  NOTIFICATION_REPOSITORY,
  NotificationDuplicateError,
  type NotificationRecord,
  type NotificationRepository,
} from './notification.repository';

/**
 * One event -> one notification (inbox item when the recipient has an account) plus its EMAIL
 * delivery. The email keeps the existing templates, queue, retries and sweeper.
 */
@Injectable()
export class EnqueueNotificationUseCase {
  private readonly logger = new Logger(EnqueueNotificationUseCase.name);

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly repository: NotificationRepository,
    @Inject(NOTIFICATION_QUEUE_PORT)
    private readonly queue: NotificationQueuePort,
    @Inject(NOTIFICATION_CONFIG)
    private readonly config: NotificationConfig,
    private readonly signals: NotificationRealtimeSignals,
  ) {}

  async execute(
    request: EnqueueNotificationRequest,
    now: Date = new Date(),
  ): Promise<EnqueueNotificationResponse> {
    const { input, rendered } = this.prepare(request, now);
    const id = randomUUID();
    const inboxVisible = isInboxVisible({
      notificationType: input.type,
      recipientUserId: input.recipientUserId,
      recipientCustomerIdentityId: input.recipientCustomerIdentityId,
    });

    let record: NotificationRecord;
    try {
      record = await this.repository.insert({
        id,
        eventId: input.dedupeKey,
        notificationType: input.type,
        recipientEmail: input.recipientEmail,
        recipientUserId: input.recipientUserId,
        recipientCustomerIdentityId: input.recipientCustomerIdentityId,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        title: rendered.subject,
        body: rendered.body,
        inboxVisible,
        data: buildNavigationData({
          notificationId: id,
          notificationType: input.type,
          referenceType: input.referenceType,
          referenceId: input.referenceId,
          actionPath: input.variables.actionPath,
        }),
        withEmailDelivery: isEmailDelivered(input.type),
        scheduledAt: input.scheduledAt,
        createdAt: now,
      });
    } catch (error) {
      if (!(error instanceof NotificationDuplicateError)) {
        throw error;
      }
      return this.existing(input.dedupeKey, input.type, input.recipientEmail);
    }

    if (record.inboxVisible) {
      this.signals.created(
        {
          userId: record.recipientUserId,
          customerIdentityId: record.recipientCustomerIdentityId,
        },
        record,
      );
    }
    if (record.emailDelivery !== undefined) {
      await this.tryQueue(record.emailDelivery.id, input.scheduledAt, now);
    }
    return {
      notificationId: record.id,
      status: emailStatus(record),
      created: true,
    };
  }

  /** Status of the order email of a notification (Operations polls it after enqueue). */
  async readDeliveryStatus(request: GetNotificationDeliveryStatusRequest) {
    if (!isUUID(request.notificationId) || !isUUID(request.orderId))
      throw new BadRequestException('Invalid notification or order ID');
    const row = await this.repository.findById(
      request.notificationId.toLowerCase(),
    );
    if (
      !row ||
      row.referenceType !== 'ORDER' ||
      row.referenceId !== request.orderId.toLowerCase() ||
      row.emailDelivery === undefined
    )
      throw new NotFoundException('Order email not found');
    return {
      status: row.emailDelivery.status,
      sentAt: row.emailDelivery.sentAt?.toISOString(),
    };
  }

  private prepare(request: EnqueueNotificationRequest, now: Date) {
    try {
      const input = validateEnqueueRequest(request, now);
      const rendered = renderNotification(
        input.type,
        input.variables,
        this.config.webBaseUrl,
      );
      return { input, rendered };
    } catch (error) {
      if (error instanceof NotificationDomainError) {
        throw notificationErrors.fromDomain(error);
      }
      throw error;
    }
  }

  private async existing(
    eventId: string,
    type: string,
    recipientEmail: string | undefined,
  ): Promise<EnqueueNotificationResponse> {
    const found = await this.repository.findByEventId(eventId);
    if (
      found === undefined ||
      found.notificationType !== type ||
      (found.recipientEmail ?? '').toLowerCase() !==
        (recipientEmail ?? '').toLowerCase()
    ) {
      throw notificationErrors.conflict(NotificationReason.DEDUPE_CONFLICT);
    }
    return {
      notificationId: found.id,
      status: emailStatus(found),
      created: false,
    };
  }

  /** A queue outage never fails the RPC: the sweeper re-queues the PENDING delivery later. */
  private async tryQueue(
    deliveryId: string,
    scheduledAt: Date,
    now: Date,
  ): Promise<void> {
    try {
      await this.queue.enqueue({
        deliveryId,
        delayMs: Math.max(0, scheduledAt.getTime() - now.getTime()),
      });
    } catch (error) {
      this.logger.warn(
        `Could not queue email delivery ${deliveryId}: ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
    }
  }
}

/** EMAIL delivery status; SKIPPED when the type is inbox-only and has no EMAIL delivery. */
function emailStatus(record: NotificationRecord): string {
  if (record.emailDelivery !== undefined) {
    return record.emailDelivery.status;
  }
  return isEmailDelivered(record.notificationType) ? 'PENDING' : 'SKIPPED';
}

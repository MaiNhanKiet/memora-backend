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
import {
  NOTIFICATION_REPOSITORY,
  NotificationDuplicateError,
  type NotificationRecord,
  type NotificationRepository,
} from './notification.repository';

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
  ) {}

  async execute(
    request: EnqueueNotificationRequest,
    now: Date = new Date(),
  ): Promise<EnqueueNotificationResponse> {
    const { input, rendered } = this.prepare(request, now);

    let record: NotificationRecord;
    try {
      record = await this.repository.insert({
        dedupeKey: input.dedupeKey,
        notificationType: input.type,
        recipientEmail: input.recipientEmail,
        recipientUserId: input.recipientUserId,
        recipientCustomerIdentityId: input.recipientCustomerIdentityId,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        title: rendered.subject,
        body: rendered.body,
        scheduledAt: input.scheduledAt,
      });
    } catch (error) {
      if (!(error instanceof NotificationDuplicateError)) {
        throw error;
      }
      return this.existing(input.dedupeKey, input.type, input.recipientEmail);
    }

    await this.tryQueue(record.id, input.scheduledAt, now);
    return { notificationId: record.id, status: record.status, created: true };
  }

  async readDeliveryStatus(request: GetNotificationDeliveryStatusRequest) {
    if (!isUUID(request.notificationId) || !isUUID(request.orderId))
      throw new BadRequestException('Invalid notification or order ID');
    const row = await this.repository.findById(
      request.notificationId.toLowerCase(),
    );
    if (
      !row ||
      row.referenceType !== 'ORDER' ||
      row.referenceId !== request.orderId.toLowerCase()
    )
      throw new NotFoundException('Order email not found');
    return { status: row.status, sentAt: row.sentAt?.toISOString() };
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
    dedupeKey: string,
    type: string,
    recipientEmail: string,
  ): Promise<EnqueueNotificationResponse> {
    const found = await this.repository.findByDedupeKey(dedupeKey);
    if (
      found === undefined ||
      found.notificationType !== type ||
      found.recipientEmail?.toLowerCase() !== recipientEmail.toLowerCase()
    ) {
      throw notificationErrors.conflict(NotificationReason.DEDUPE_CONFLICT);
    }
    return { notificationId: found.id, status: found.status, created: false };
  }

  /** A queue outage never fails the RPC: the sweeper re-queues the PENDING row later. */
  private async tryQueue(
    notificationId: string,
    scheduledAt: Date,
    now: Date,
  ): Promise<void> {
    try {
      await this.queue.enqueue({
        notificationId,
        delayMs: Math.max(0, scheduledAt.getTime() - now.getTime()),
      });
    } catch (error) {
      this.logger.warn(
        `Could not queue notification ${notificationId}: ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
    }
  }
}

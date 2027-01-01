import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PLATFORM_NOTIFICATION_SERVICE_NAME,
  type CountOwnUnreadNotificationsRequest,
  type CountOwnUnreadNotificationsResponse,
  type EnqueueNotificationRequest,
  type EnqueueNotificationResponse,
  type GetNotificationDeliveryStatusRequest,
  type InAppNotification,
  type ListOwnNotificationsRequest,
  type ListOwnNotificationsResponse,
  type MarkAllOwnNotificationsReadRequest,
  type MarkAllOwnNotificationsReadResponse,
  type NotificationDeliveryStatus,
  type OwnNotificationRequest,
  type PlatformNotificationServiceGrpcController,
  type SendTestNotificationRequest,
  type SendTestNotificationResponse,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { InboxUseCases } from '../application/inbox.use-cases';
import { SendNotificationUseCase } from '../application/send-notification.use-case';
import { SendTestNotificationUseCase } from '../application/send-test-notification.use-case';

@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class NotificationGrpcController implements PlatformNotificationServiceGrpcController {
  constructor(
    private readonly inbox: InboxUseCases,
    private readonly sender: SendNotificationUseCase,
    private readonly tester: SendTestNotificationUseCase,
  ) {}

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'ListOwnNotifications')
  listOwnNotifications(
    request: ListOwnNotificationsRequest,
  ): Promise<ListOwnNotificationsResponse> {
    return this.inbox.list(request);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'GetOwnNotification')
  getOwnNotification(
    request: OwnNotificationRequest,
  ): Promise<InAppNotification> {
    return this.inbox.get(request);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'CountOwnUnreadNotifications')
  countOwnUnreadNotifications(
    request: CountOwnUnreadNotificationsRequest,
  ): Promise<CountOwnUnreadNotificationsResponse> {
    return this.inbox.countUnread(request);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'MarkOwnNotificationRead')
  markOwnNotificationRead(
    request: OwnNotificationRequest,
  ): Promise<InAppNotification> {
    return this.inbox.markRead(request);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'MarkOwnNotificationUnread')
  markOwnNotificationUnread(
    request: OwnNotificationRequest,
  ): Promise<InAppNotification> {
    return this.inbox.markUnread(request);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'MarkAllOwnNotificationsRead')
  markAllOwnNotificationsRead(
    request: MarkAllOwnNotificationsReadRequest,
  ): Promise<MarkAllOwnNotificationsReadResponse> {
    return this.inbox.markAllRead(request);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'EnqueueNotification')
  enqueueNotification(
    request: EnqueueNotificationRequest,
  ): Promise<EnqueueNotificationResponse> {
    return this.sender.execute(request);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'SendTestNotification')
  sendTestNotification(
    request: SendTestNotificationRequest,
  ): Promise<SendTestNotificationResponse> {
    return this.tester.execute(request);
  }

  @GrpcMethod(
    PLATFORM_NOTIFICATION_SERVICE_NAME,
    'GetNotificationDeliveryStatus',
  )
  getNotificationDeliveryStatus(
    request: GetNotificationDeliveryStatusRequest,
  ): Promise<NotificationDeliveryStatus> {
    return this.sender.deliveryStatus(request);
  }
}

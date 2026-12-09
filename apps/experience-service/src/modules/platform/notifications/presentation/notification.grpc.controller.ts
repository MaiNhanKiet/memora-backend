import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  parseVerifiedActor,
  requireUserActor,
  type VerifiedActorWire,
} from '@app/common';
import {
  PLATFORM_NOTIFICATION_SERVICE_NAME,
  type EnqueueNotificationRequest,
  type AnnounceDeliveryTripRequest,
  type AnnounceShipperDeliveryChangeRequest,
  type CountOwnUnreadNotificationsRequest,
  type ListOwnNotificationsRequest,
  type MarkAllOwnNotificationsReadRequest,
  type MarkOwnNotificationReadRequest,
  type OwnNotificationRequest,
  type EnqueueNotificationResponse,
  type GetNotificationDeliveryStatusRequest,
  type PlatformNotificationServiceGrpcController,
  type RegisterOwnPushDeviceRequest,
  type UnregisterOwnPushDeviceRequest,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { EnqueueNotificationUseCase } from '../application/enqueue-notification.use-case';
import {
  InAppNotificationsUseCases,
  type InboxActor,
} from '../application/in-app-notifications.use-cases';
import { PushDevicesUseCases } from '../application/push-devices.use-cases';

/** Signed-in user only; the inbox is scoped to its user id and linked customer identity. */
function inboxActor(actor: VerifiedActorWire | undefined): InboxActor {
  const user = requireUserActor(parseVerifiedActor(actor));
  return { userId: user.userId, customerIdentityId: user.customerIdentityId };
}

/** Thin internal gRPC adapter. Validation and error mapping live in the use case. */
@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class NotificationGrpcController implements PlatformNotificationServiceGrpcController {
  constructor(
    private readonly enqueueNotificationUseCase: EnqueueNotificationUseCase,
    private readonly inApp: InAppNotificationsUseCases,
    private readonly pushDevices: PushDevicesUseCases,
  ) {}

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'AnnounceDeliveryTrip')
  announceDeliveryTrip(request: AnnounceDeliveryTripRequest) {
    return this.inApp.announce(request);
  }

  @GrpcMethod(
    PLATFORM_NOTIFICATION_SERVICE_NAME,
    'AnnounceShipperDeliveryChange',
  )
  announceShipperDeliveryChange(request: AnnounceShipperDeliveryChangeRequest) {
    return this.inApp.announceShipperChange(request);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'ListOwnNotifications')
  listOwnNotifications(request: ListOwnNotificationsRequest) {
    return this.inApp.list(inboxActor(request.actor), {
      page: request.page,
      limit: request.limit,
      unreadOnly: request.unreadOnly === true,
      cursor: request.cursor,
      status: request.status,
    });
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'GetOwnNotification')
  getOwnNotification(request: OwnNotificationRequest) {
    return this.inApp.get(inboxActor(request.actor), request.notificationId);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'CountOwnUnreadNotifications')
  countOwnUnreadNotifications(request: CountOwnUnreadNotificationsRequest) {
    return this.inApp.countUnread(inboxActor(request.actor));
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'MarkOwnNotificationRead')
  markOwnNotificationRead(request: MarkOwnNotificationReadRequest) {
    return this.inApp.markRead(
      inboxActor(request.actor),
      request.notificationId,
    );
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'MarkOwnNotificationUnread')
  markOwnNotificationUnread(request: OwnNotificationRequest) {
    return this.inApp.markUnread(
      inboxActor(request.actor),
      request.notificationId,
    );
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'MarkAllOwnNotificationsRead')
  markAllOwnNotificationsRead(request: MarkAllOwnNotificationsReadRequest) {
    return this.inApp.markAllRead(inboxActor(request.actor));
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'DeleteOwnNotification')
  deleteOwnNotification(request: OwnNotificationRequest) {
    return this.inApp.delete(inboxActor(request.actor), request.notificationId);
  }

  @GrpcMethod(
    PLATFORM_NOTIFICATION_SERVICE_NAME,
    'GetNotificationDeliveryStatus',
  )
  getNotificationDeliveryStatus(request: GetNotificationDeliveryStatusRequest) {
    return this.enqueueNotificationUseCase.readDeliveryStatus(request);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'RegisterOwnPushDevice')
  registerOwnPushDevice(request: RegisterOwnPushDeviceRequest) {
    return this.pushDevices.register(inboxActor(request.actor), {
      installationId: request.installationId,
      fcmToken: request.fcmToken,
      platform: request.platform,
      appVersion: request.appVersion,
    });
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'UnregisterOwnPushDevice')
  unregisterOwnPushDevice(request: UnregisterOwnPushDeviceRequest) {
    return this.pushDevices.unregister(
      inboxActor(request.actor),
      request.installationId,
    );
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'EnqueueNotification')
  enqueueNotification(
    request: EnqueueNotificationRequest,
  ): Promise<EnqueueNotificationResponse> {
    return this.enqueueNotificationUseCase.execute(request);
  }
}

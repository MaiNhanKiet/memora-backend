import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  PLATFORM_NOTIFICATION_SERVICE_NAME,
  type EnqueueNotificationRequest,
  type AnnounceDeliveryTripRequest,
  type AnnounceShipperDeliveryChangeRequest,
  type ListOwnNotificationsRequest,
  type MarkAllOwnNotificationsReadRequest,
  type MarkOwnNotificationReadRequest,
  type EnqueueNotificationResponse,
  type GetNotificationDeliveryStatusRequest,
  type PlatformNotificationServiceGrpcController,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { EnqueueNotificationUseCase } from '../application/enqueue-notification.use-case';
import { InAppNotificationsUseCases } from '../application/in-app-notifications.use-cases';

/** Thin internal gRPC adapter. Validation and error mapping live in the use case. */
@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class NotificationGrpcController implements PlatformNotificationServiceGrpcController {
  constructor(
    private readonly enqueueNotificationUseCase: EnqueueNotificationUseCase,
    private readonly inApp: InAppNotificationsUseCases,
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
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.inApp.list(
      actor.userId,
      request.page,
      request.limit,
      request.unreadOnly === true,
    );
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'MarkOwnNotificationRead')
  markOwnNotificationRead(request: MarkOwnNotificationReadRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.inApp.markRead(actor.userId, request.notificationId);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'MarkAllOwnNotificationsRead')
  markAllOwnNotificationsRead(request: MarkAllOwnNotificationsReadRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.inApp.markAllRead(actor.userId);
  }

  @GrpcMethod(
    PLATFORM_NOTIFICATION_SERVICE_NAME,
    'GetNotificationDeliveryStatus',
  )
  getNotificationDeliveryStatus(request: GetNotificationDeliveryStatusRequest) {
    return this.enqueueNotificationUseCase.readDeliveryStatus(request);
  }

  @GrpcMethod(PLATFORM_NOTIFICATION_SERVICE_NAME, 'EnqueueNotification')
  enqueueNotification(
    request: EnqueueNotificationRequest,
  ): Promise<EnqueueNotificationResponse> {
    return this.enqueueNotificationUseCase.execute(request);
  }
}

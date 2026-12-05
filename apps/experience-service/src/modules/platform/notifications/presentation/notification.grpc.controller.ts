import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PLATFORM_NOTIFICATION_SERVICE_NAME,
  type EnqueueNotificationRequest,
  type EnqueueNotificationResponse,
  type GetNotificationDeliveryStatusRequest,
  type PlatformNotificationServiceGrpcController,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { EnqueueNotificationUseCase } from '../application/enqueue-notification.use-case';

/** Thin internal gRPC adapter. Validation and error mapping live in the use case. */
@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class NotificationGrpcController implements PlatformNotificationServiceGrpcController {
  constructor(
    private readonly enqueueNotificationUseCase: EnqueueNotificationUseCase,
  ) {}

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

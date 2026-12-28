import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PLATFORM_NOTIFICATION_SERVICE_NAME,
  type EnqueueNotificationRequest,
  type NotificationSenderClient,
} from '@app/contracts';
import { EXPERIENCE_GRPC } from '../../../shared/experience-grpc/experience-grpc.module';
import type { PickupNotificationDelivery } from '../application/pickup-notification-delivery.port';

@Injectable()
export class ExperiencePickupNotificationDelivery implements PickupNotificationDelivery {
  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly connection: OutboundGrpcConnection,
  ) {}

  get configured() {
    return this.connection.isConfigured;
  }

  enqueue(request: EnqueueNotificationRequest) {
    return firstValueFrom(
      this.client()
        .enqueueNotification(request, this.connection.metadata())
        .pipe(timeout(3000)),
    );
  }

  status(notificationId: string) {
    return firstValueFrom(
      this.client()
        .getNotificationDeliveryStatus(
          { notificationId },
          this.connection.metadata(),
        )
        .pipe(timeout(3000)),
    );
  }

  private client(): NotificationSenderClient {
    if (!this.configured)
      throw new ServiceUnavailableException(
        'Experience notifications unavailable',
      );
    return this.connection.service<NotificationSenderClient>(
      PLATFORM_NOTIFICATION_SERVICE_NAME,
    );
  }
}

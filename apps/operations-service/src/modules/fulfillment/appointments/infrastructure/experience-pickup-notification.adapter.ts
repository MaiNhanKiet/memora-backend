import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PLATFORM_NOTIFICATION_SERVICE_NAME,
  type EnqueueNotificationRequest,
  type EnqueueNotificationResponse,
  type GetNotificationDeliveryStatusRequest,
  type NotificationDeliveryStatus,
  type InAppNotificationClient,
  type AnnounceDeliveryTripRequest,
  type AnnounceShipperDeliveryChangeRequest,
} from '@app/contracts';
import { EXPERIENCE_GRPC } from '../../../shared/experience-grpc/experience-grpc.module';
import type { PickupNotificationDelivery } from '../application/pickup-notification-delivery.port';

interface NotificationClient extends Pick<
  InAppNotificationClient,
  'announceDeliveryTrip' | 'announceShipperDeliveryChange'
> {
  enqueueNotification(
    request: EnqueueNotificationRequest,
    metadata?: Metadata,
  ): Observable<EnqueueNotificationResponse>;
  getNotificationDeliveryStatus(
    request: GetNotificationDeliveryStatusRequest,
    metadata?: Metadata,
  ): Observable<NotificationDeliveryStatus>;
}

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

  announceTrip(request: AnnounceDeliveryTripRequest) {
    return firstValueFrom(
      this.client()
        .announceDeliveryTrip(request, this.connection.metadata())
        .pipe(timeout(3000)),
    );
  }

  announceShipperChange(request: AnnounceShipperDeliveryChangeRequest) {
    return firstValueFrom(
      this.client()
        .announceShipperDeliveryChange(request, this.connection.metadata())
        .pipe(timeout(3000)),
    );
  }

  status(notificationId: string, orderId: string) {
    return firstValueFrom(
      this.client()
        .getNotificationDeliveryStatus(
          { notificationId, orderId },
          this.connection.metadata(),
        )
        .pipe(timeout(3000)),
    );
  }

  private client(): NotificationClient {
    if (!this.configured)
      throw new ServiceUnavailableException(
        'Experience notifications unavailable',
      );
    return this.connection.service<NotificationClient>(
      PLATFORM_NOTIFICATION_SERVICE_NAME,
    );
  }
}

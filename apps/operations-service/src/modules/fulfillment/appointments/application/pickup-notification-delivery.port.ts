import type {
  AnnounceDeliveryTripRequest,
  AnnounceDeliveryTripResponse,
  EnqueueNotificationRequest,
  EnqueueNotificationResponse,
  NotificationDeliveryStatus,
} from '@app/contracts';
export const PICKUP_NOTIFICATION_DELIVERY = Symbol(
  'PICKUP_NOTIFICATION_DELIVERY',
);

export interface PickupNotificationDelivery {
  announceTrip(
    request: AnnounceDeliveryTripRequest,
  ): Promise<AnnounceDeliveryTripResponse>;
  readonly configured: boolean;
  enqueue(
    request: EnqueueNotificationRequest,
  ): Promise<EnqueueNotificationResponse>;
  status(
    notificationId: string,
    orderId: string,
  ): Promise<NotificationDeliveryStatus>;
}

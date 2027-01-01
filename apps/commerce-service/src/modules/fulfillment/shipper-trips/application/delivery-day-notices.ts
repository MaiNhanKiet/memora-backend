import { Injectable } from '@nestjs/common';
import type { DeliveredOrder } from '../../../shared/deliveries/delivery-notices';
import { Notices } from '../../../shared/experience-grpc/notices';
import { completedNotice } from '../../../shared/orders/completed-notice';
import { vietnamTime } from '../../../shared/vietnam-day';
import type { Arrival } from '../../shared/domain/told-times';

/** What people hear while a trip is on its way. Sent after the commit; never with a code. */
@Injectable()
export class DeliveryDayNotices {
  constructor(private readonly notices: Notices) {}

  departed(stops: readonly Arrival[]): void {
    for (const { deliveryId, orderId, orderCode, customerId } of stops) {
      void this.notices.send({
        eventKey: `delivery:${deliveryId}:departed`,
        notificationType: 'DELIVERY_DEPARTED',
        userId: customerId,
        variables: { orderCode, actionPath: `/orders/${orderId}` },
      });
    }
  }

  soon({ deliveryId, orderId, orderCode, customerId, arrivesAt }: Arrival) {
    void this.notices.send({
      eventKey: `delivery:${deliveryId}:soon`,
      notificationType: 'DELIVERY_ETA_NEAR',
      userId: customerId,
      variables: {
        orderCode,
        estimatedArrival: vietnamTime(arrivesAt),
        actionPath: `/orders/${orderId}`,
      },
    });
  }

  completed(order: DeliveredOrder, warrantyUntil: Date): void {
    void this.notices.send(completedNotice(order, warrantyUntil));
  }

  failed(
    deliveryId: string,
    { orderId, orderCode, customerId }: DeliveredOrder,
  ): void {
    void this.notices.send({
      eventKey: `delivery:${deliveryId}:failed`,
      notificationType: 'DELIVERY_FAILED',
      userId: customerId,
      variables: { orderCode, actionPath: `/orders/${orderId}` },
    });
    this.tellManager(`delivery:${deliveryId}:failed-manager`, {
      orderCode,
      actionPath: `/admin/orders/${orderId}`,
    });
  }

  /** `tripDate`: `YYYY-MM-DD` */
  parcelIssue(
    deliveryId: string,
    { orderCode }: DeliveredOrder,
    tripDate: string,
  ): void {
    this.tellManager(`delivery:${deliveryId}:parcel:${Date.now()}`, {
      orderCode,
      cause: 'PARCEL_ISSUE',
      actionPath: `/admin/fulfillment/delivery-trips?date=${tripDate}`,
    });
  }

  /** A code that is made later can be locked too. */
  codeLocked(
    deliveryId: string,
    { orderId, orderCode }: Pick<DeliveredOrder, 'orderId' | 'orderCode'>,
  ): void {
    this.tellManager(`delivery:${deliveryId}:locked:${Date.now()}`, {
      orderCode,
      cause: 'CODE_LOCKED',
      actionPath: `/admin/orders/${orderId}`,
    });
  }

  private tellManager(
    eventKey: string,
    variables: Record<string, string>,
  ): void {
    void this.notices.send({
      eventKey,
      notificationType: 'DELIVERY_EXCEPTION',
      roleCode: 'MANAGER',
      variables,
    });
  }
}

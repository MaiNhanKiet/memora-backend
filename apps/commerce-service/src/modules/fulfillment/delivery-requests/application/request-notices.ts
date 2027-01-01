import { Injectable } from '@nestjs/common';
import type { DeliveryRequest } from '@app/contracts';
import {
  SESSIONS,
  type DeliveredOrder,
} from '../../../shared/deliveries/delivery-notices';
import { dayMonthYear, vnd } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';

/** Sent after the commit, once for each change. */
@Injectable()
export class RequestNotices {
  constructor(private readonly notices: Notices) {}

  received(
    { orderCode }: Pick<DeliveredOrder, 'orderCode'>,
    { requestId, requestType }: DeliveryRequest,
  ): void {
    void this.notices.send({
      eventKey: `delivery-request:${requestId}:received`,
      notificationType: 'DELIVERY_REQUEST_RECEIVED',
      roleCode: 'MANAGER',
      variables: {
        orderCode,
        actionPath: `/admin/fulfillment/delivery-requests?requestType=${requestType}`,
      },
    });
  }

  /** The store can propose another day later, so the moment is a part of the name. */
  proposed(order: DeliveredOrder, request: DeliveryRequest): void {
    const { requestId, delivery, feeVnd, repliedAt } = request;
    if (!delivery || feeVnd === undefined) return;
    void this.notices.send({
      eventKey: `delivery-request:${requestId}:proposed:${repliedAt}`,
      notificationType: 'DELIVERY_PROPOSAL',
      userId: order.customerId,
      variables: {
        orderCode: order.orderCode,
        deliveryDate: dayMonthYear(delivery.deliveryDate),
        deliverySession: SESSIONS[delivery.shift],
        feeAmount: vnd(BigInt(feeVnd)),
        actionPath: `/orders/${order.orderId}`,
      },
    });
  }

  /** REJECTED, by the store or because the time was over. */
  declined(order: DeliveredOrder, request: DeliveryRequest): void {
    if (request.requestType === 'SAME_DAY') {
      this.sameDayResult(order, request, 'DECLINED');
      return;
    }
    void this.notices.send({
      eventKey: `delivery-request:${request.requestId}:declined`,
      notificationType: 'DELIVERY_PROPOSAL',
      userId: order.customerId,
      variables: {
        orderCode: order.orderCode,
        outcome: 'DECLINED',
        // A variable of a notice is one line.
        replyNote: (request.replyNote ?? '').replace(/[\s\p{Cc}]+/gu, ' '),
        actionPath: `/orders/${order.orderId}`,
      },
    });
  }

  sameDayApproved(order: DeliveredOrder, request: DeliveryRequest): void {
    this.sameDayResult(order, request, 'APPROVED');
  }

  private sameDayResult(
    { orderId, orderCode, customerId }: DeliveredOrder,
    { requestId }: DeliveryRequest,
    result: 'APPROVED' | 'DECLINED',
  ): void {
    void this.notices.send({
      eventKey: `delivery-request:${requestId}:result`,
      notificationType: 'DELIVERY_SAME_DAY_RESULT',
      userId: customerId,
      variables: { orderCode, result, actionPath: `/orders/${orderId}` },
    });
  }
}

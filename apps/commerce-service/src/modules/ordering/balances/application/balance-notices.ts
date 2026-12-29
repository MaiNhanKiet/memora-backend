import { Injectable } from '@nestjs/common';
import { DeliveryNotices } from '../../../shared/deliveries/delivery-notices';
import { vnd } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import type { NoticedOrder } from '../../shared/application/received-money';
import type { BalanceReceipt } from './balance.repository';

type Applied = Extract<BalanceReceipt, { kind: 'APPLIED' }>;

/** Sent after the commit. */
@Injectable()
export class BalanceNotices {
  constructor(
    private readonly notices: Notices,
    private readonly deliveries: DeliveryNotices,
  ) {}

  /** One for the customer. The Manager hears of it only when too much came. */
  paid(
    { order, paymentId, booked, needsDate, remainingVnd }: Applied,
    amountVnd: bigint,
  ): void {
    this.deliveries.tripShortened(booked?.shortenedTrip);
    if (booked) this.deliveries.booked(order, booked, amountVnd);
    else {
      void this.notices.send({
        eventKey: `order:${order.orderId}:balance-paid:${paymentId}`,
        notificationType: 'PAYMENT_SUCCEEDED',
        userId: order.customerId,
        variables: {
          orderCode: order.orderCode,
          paymentLabel: 'tiền còn lại',
          amount: vnd(amountVnd),
          ...(remainingVnd > 0n && {
            remainingAmount: vnd(remainingVnd),
            nextStep: 'PAY_REST',
          }),
          ...(needsDate && { nextStep: 'CHOOSE_DATE' }),
          actionPath: `/orders/${order.orderId}`,
        },
      });
    }
    if (remainingVnd < 0n) {
      this.refundNeeded(order, paymentId, -remainingVnd, 'BALANCE_OVERPAID');
    }
  }

  /** Money came that the order cannot use. */
  refundNeeded(
    { orderId, orderCode }: NoticedOrder,
    paymentId: string,
    amountVnd: bigint,
    cause: 'LATE_MONEY' | 'BALANCE_OVERPAID',
  ): void {
    void this.notices.send({
      eventKey: `order:${orderId}:unexpected-money:${paymentId}`,
      notificationType: 'REFUND_NEEDS_REVIEW',
      roleCode: 'MANAGER',
      variables: {
        orderCode,
        amount: vnd(amountVnd),
        cause,
        actionPath: `/admin/orders/${orderId}`,
      },
    });
  }
}

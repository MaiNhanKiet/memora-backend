import { Injectable } from '@nestjs/common';
import { DeliveryNotices } from '../../../shared/deliveries/delivery-notices';
import { vnd } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import { withDocument } from '../../order-documents/application/notice-document';
import type { StoredDocument } from '../../order-documents/application/order-documents.ports';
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

  /** One for the customer, once its document is made or could not be. The Manager hears of it only when too much came. */
  paid(
    { order, paymentId, booked, needsDate, remainingVnd }: Applied,
    amountVnd: bigint,
    paper: Promise<StoredDocument | undefined>,
  ): void {
    this.deliveries.tripShortened(booked?.shortenedTrip);
    void paper.then((document) => {
      if (booked) {
        return this.deliveries.booked(order, booked, {
          amountVnd,
          document,
        });
      }
      return this.notices.send(
        withDocument(
          {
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
          },
          document,
        ),
      );
    });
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

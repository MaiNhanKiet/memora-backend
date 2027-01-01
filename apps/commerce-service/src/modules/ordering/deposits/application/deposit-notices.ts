import { Injectable } from '@nestjs/common';
import { vnd } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import { withDocument } from '../../order-documents/application/notice-document';
import type { StoredDocument } from '../../order-documents/application/order-documents.ports';
import type { NoticedOrder } from '../../shared/application/received-money';

/** Sent after the commit. Nobody waits for a notice, and a lost one fails nothing. */
@Injectable()
export class DepositNotices {
  constructor(private readonly notices: Notices) {}

  /** The customer hears of it once the receipt is made, or could not be. */
  paid(
    order: NoticedOrder,
    amountVnd: bigint,
    remainingVnd: bigint,
    receipt: Promise<StoredDocument | undefined>,
  ): void {
    void receipt.then((document) =>
      this.notices.send(
        withDocument(
          {
            eventKey: `order:${order.orderId}:deposit-paid`,
            notificationType: 'PAYMENT_SUCCEEDED',
            userId: order.customerId,
            variables: {
              orderCode: order.orderCode,
              paymentLabel: 'tiền cọc',
              amount: vnd(amountVnd),
              remainingAmount: vnd(remainingVnd),
              actionPath: `/orders/${order.orderId}`,
            },
          },
          document,
        ),
      ),
    );
    void this.notices.send({
      eventKey: `order:${order.orderId}:deposited`,
      notificationType: 'ORDER_DEPOSITED',
      roleCode: 'MANAGER',
      variables: {
        orderCode: order.orderCode,
        actionPath: `/admin/orders/${order.orderId}`,
      },
    });
  }

  /** A print is missing, or one that was chosen has to be drawn and confirmed. */
  engravingRequired(
    { orderId, orderCode, customerId }: NoticedOrder,
    task: 'FINGERPRINT' | 'CONFIRM',
  ): void {
    void this.notices.send({
      eventKey: `order:${orderId}:engraving:deposit`,
      notificationType: 'ENGRAVING_REQUIRED',
      userId: customerId,
      variables: { orderCode, task, actionPath: `/orders/${orderId}` },
    });
  }

  /** Money came that the order cannot use. */
  refundNeeded(
    order: NoticedOrder,
    amountVnd: bigint,
    cause: 'LATE_MONEY' | 'WRONG_AMOUNT',
  ): void {
    void this.notices.send({
      eventKey: `order:${order.orderId}:unexpected-money:${amountVnd}`,
      notificationType: 'REFUND_NEEDS_REVIEW',
      roleCode: 'MANAGER',
      variables: {
        orderCode: order.orderCode,
        amount: vnd(amountVnd),
        cause,
        actionPath: `/admin/orders/${order.orderId}`,
      },
    });
  }

  expired(order: NoticedOrder): void {
    if (order.isGuest) return;
    void this.notices.send({
      eventKey: `order:${order.orderId}:deposit-expired`,
      notificationType: 'ORDER_PAYMENT_EXPIRED',
      userId: order.customerId,
      variables: {
        orderCode: order.orderCode,
        actionPath: `/orders/${order.orderId}`,
      },
    });
  }
}

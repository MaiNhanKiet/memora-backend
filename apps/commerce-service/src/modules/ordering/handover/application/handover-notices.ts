import { Injectable } from '@nestjs/common';
import { vnd } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import { completedNotice } from '../../../shared/orders/completed-notice';
import type { NoticedOrder } from '../../shared/application/received-money';
import type { WaitingOrder } from './handover.repository';

/** Experience sends a notice with the same key once, however often and from wherever it is asked. */
@Injectable()
export class HandoverNotices {
  constructor(private readonly notices: Notices) {}

  /** Sent after the commit. */
  completed(order: NoticedOrder, warrantyUntil: Date): void {
    void this.notices.send(completedNotice(order, warrantyUntil));
  }

  /** Nobody but a Manager sends money. */
  feeToSendBack({ orderId, orderCode }: NoticedOrder, amountVnd: bigint): void {
    void this.notices.send({
      eventKey: `order:${orderId}:delivery-fee-back`,
      notificationType: 'REFUND_NEEDS_REVIEW',
      roleCode: 'MANAGER',
      variables: {
        orderCode,
        amount: vnd(amountVnd),
        cause: 'DELIVERY_FEE_BACK',
        actionPath: `/admin/orders/${orderId}`,
      },
    });
  }

  remind(order: WaitingOrder, days: number): void {
    const { orderId, orderCode, customerId, isCollected, remainingVnd } = order;
    void this.notices.send({
      eventKey: keyOf(order, days),
      notificationType: 'PICKUP_REMINDER',
      userId: customerId,
      variables: {
        orderCode,
        reminderDay: String(days),
        ...(!isCollected && { nextStep: 'CHOOSE_DATE' }),
        ...(remainingVnd > 0n && { remainingAmount: vnd(remainingVnd) }),
        actionPath: `/orders/${orderId}`,
      },
    });
  }

  stale(order: WaitingOrder, days: number): void {
    const { orderId, orderCode } = order;
    void this.notices.send({
      eventKey: keyOf(order, days),
      notificationType: 'ORDER_STALE',
      roleCode: 'MANAGER',
      variables: {
        orderCode,
        waitingDays: String(days),
        actionPath: `/admin/orders/${orderId}`,
      },
    });
  }
}

/** Rings that come back from a delivery are waited for from the start again. */
function keyOf({ orderId, since }: WaitingOrder, days: number): string {
  return `order:${orderId}:pickup:${since.getTime()}:${days}`;
}

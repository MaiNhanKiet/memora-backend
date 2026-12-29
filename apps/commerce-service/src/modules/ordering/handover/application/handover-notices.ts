import { Injectable } from '@nestjs/common';
import { dayMonthYear } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import { vietnamDate } from '../../../shared/vietnam-day';
import type { NoticedOrder } from '../../shared/application/received-money';
import type { WaitingOrder } from './handover.repository';

/** Experience sends a notice with the same key once, however often and from wherever it is asked. */
@Injectable()
export class HandoverNotices {
  constructor(private readonly notices: Notices) {}

  /** Sent after the commit. */
  completed(
    { orderId, orderCode, customerId }: NoticedOrder,
    warrantyUntil: Date,
  ): void {
    void this.notices.send({
      eventKey: `order:${orderId}:completed`,
      notificationType: 'ORDER_COMPLETED',
      userId: customerId,
      variables: {
        orderCode,
        warrantyUntil: dayMonthYear(vietnamDate(warrantyUntil)),
        actionPath: `/orders/${orderId}`,
      },
    });
  }

  remind(order: WaitingOrder, days: number): void {
    const { orderId, orderCode, customerId, isCollected } = order;
    void this.notices.send({
      eventKey: keyOf(order, days),
      notificationType: 'PICKUP_REMINDER',
      userId: customerId,
      variables: {
        orderCode,
        reminderDay: String(days),
        ...(!isCollected && { nextStep: 'CHOOSE_DATE' }),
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

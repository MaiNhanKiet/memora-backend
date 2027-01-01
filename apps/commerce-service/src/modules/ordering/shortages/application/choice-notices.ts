import { Injectable } from '@nestjs/common';
import { dayMonthYear, vnd } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import { partList } from '../../../shared/stock-levels/shortage-notices';
import type { ManagerAnswer } from '../../shared/domain/shortage';
import type { Reminder } from '../domain/reminder';
import type {
  Chosen,
  NoticedShortage,
  ShortageKey,
  UndecidedOrder,
} from './shortage.repository';

type NoticedOrder = Pick<
  UndecidedOrder,
  'orderId' | 'orderCode' | 'customerId'
>;

/** Sent after the commit. Nobody waits for a notice, and a lost one fails nothing. */
@Injectable()
export class ChoiceNotices {
  constructor(private readonly notices: Notices) {}

  answered(shortage: NoticedShortage, shortageId: string, at: Date): void {
    const { customerId } = shortage;
    if (!customerId) return;
    this.toCustomer(
      { ...shortage, customerId },
      `shortage:${shortageId}:answered:${at.getTime()}`,
      { ...situationOf([shortage]), partName: partList([shortage.partName]) },
    );
  }

  /** `eventKey`: the same reminder never arrives twice. */
  remind(order: UndecidedOrder, { to, days }: Reminder, eventKey: string) {
    if (to === 'CUSTOMER') {
      this.toCustomer(order, eventKey, {
        ...situationOf(order.parts),
        partName: partList(order.parts.map(({ name }) => name)),
        reminder: String(days),
      });
      return;
    }
    void this.notices.send({
      eventKey,
      notificationType: 'ORDER_STALE',
      roleCode: 'MANAGER',
      variables: {
        orderCode: order.orderCode,
        waitingDays: String(days),
        actionPath: `/admin/orders/${order.orderId}`,
      },
    });
  }

  /** The customer chose something that leaves money for them. */
  refundNeeded(
    { orderId, shortageId }: ShortageKey,
    { orderCode, refund }: Chosen,
  ): void {
    if (!refund) return;
    void this.notices.send({
      eventKey: `shortage:${shortageId}:refund`,
      notificationType: 'REFUND_NEEDS_REVIEW',
      roleCode: 'MANAGER',
      variables: {
        orderCode,
        amount: vnd(refund.amountVnd),
        cause: refund.cause,
        actionPath: `/admin/orders/${orderId}`,
      },
    });
  }

  private toCustomer(
    { orderId, orderCode, customerId }: NoticedOrder,
    eventKey: string,
    variables: Record<string, string>,
  ): void {
    void this.notices.send({
      eventKey,
      notificationType: 'MATERIAL_DELAYED',
      userId: customerId,
      variables: { orderCode, ...variables, actionPath: `/orders/${orderId}` },
    });
  }
}

/** Of several parts: one that never comes, else the latest day. */
function situationOf(parts: readonly ManagerAnswer[]): Record<string, string> {
  if (parts.some(({ isUnavailable }) => isUnavailable)) {
    return { situation: 'UNAVAILABLE' };
  }
  const last = parts
    .map(({ expectedAt = '' }) => expectedAt)
    .sort()
    .at(-1);
  return { situation: 'DATE_KNOWN', expectedDate: dayMonthYear(last ?? '') };
}

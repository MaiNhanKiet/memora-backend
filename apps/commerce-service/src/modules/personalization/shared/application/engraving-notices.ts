import { Injectable } from '@nestjs/common';
import { Notices } from '../../../shared/experience-grpc/notices';
import type { NoticedOrder } from '../domain/open-print';

/**
 * Sent after the commit; nobody waits for one. Experience sends a notice with the same key once to
 * each person, however often and from wherever it is asked.
 */
@Injectable()
export class EngravingNotices {
  constructor(private readonly notices: Notices) {}

  /** FINGERPRINT: come to the store. CONFIRM: look at the drawing. */
  ask(
    { orderId, orderCode, customerId }: NoticedOrder,
    task: 'FINGERPRINT' | 'CONFIRM',
    key: string,
  ): void {
    void this.notices.send({
      eventKey: `order:${orderId}:engraving:${key}`,
      notificationType: 'ENGRAVING_REQUIRED',
      userId: customerId,
      variables: { orderCode, task, actionPath: `/orders/${orderId}` },
    });
  }

  readyToAssign({ orderId, orderCode }: NoticedOrder, ringItemId: string) {
    void this.notices.send({
      eventKey: `ring:${ringItemId}:ready-to-assign`,
      notificationType: 'ORDER_DEPOSITED',
      roleCode: 'MANAGER',
      variables: {
        orderCode,
        stage: 'READY_TO_ASSIGN',
        actionPath: `/admin/orders/${orderId}`,
      },
    });
  }

  stale({ orderId, orderCode }: NoticedOrder, days: number, key: string): void {
    void this.notices.send({
      eventKey: `order:${orderId}:engraving:${key}`,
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

import { Injectable } from '@nestjs/common';
import { NOTIFICATION_MAX_VARIABLE_LENGTH } from '@app/contracts';
import { Notices } from '../experience-grpc/notices';
import { ReadyRings } from '../ring-readiness/ready-rings';
import type { ShortOrder } from './write-shortages';

/** More of them only make the notice hard to read; the order shows all. */
const PARTS_SHOWN = 3;

/** Call it after the commit with what `serveWaitingRings` gave. Nobody waits for a notice. */
@Injectable()
export class ShortageNotices {
  constructor(
    private readonly notices: Notices,
    private readonly readyRings: ReadyRings,
  ) {}

  /**
   * The Manager hears of every new shortage, the customer only of the first one of the order. Other rings
   * may have got what they waited for.
   */
  opened(orders: readonly ShortOrder[]): void {
    this.readyRings.partsCame();
    for (const order of orders) {
      const { orderId, orderCode, shortageId, parts, exchange } = order;
      void this.notices.send({
        eventKey: `shortage:${shortageId}:opened`,
        notificationType: 'MATERIAL_SHORTAGE',
        roleCode: 'MANAGER',
        variables: {
          orderCode,
          parts: partList(
            parts.map(({ name, quantity }) => `${quantity} × ${name}`),
          ),
          ...(exchange && { claimNo: exchange.claimCode }),
          actionPath: exchange
            ? `/admin/claims/${exchange.claimId}`
            : `/admin/orders/${orderId}`,
        },
      });
      if (!order.isFirst) continue;
      void this.notices.send({
        eventKey: `shortage:${shortageId}:delayed`,
        notificationType: 'MATERIAL_DELAYED',
        userId: order.customerId,
        variables: {
          orderCode,
          situation: 'NO_ANSWER',
          partName: partList(parts.map(({ name }) => name)),
          actionPath: `/orders/${orderId}`,
        },
      });
    }
  }
}

export function partList(parts: readonly string[]): string {
  const more = parts.length - PARTS_SHOWN;
  return [
    parts.slice(0, PARTS_SHOWN).join('; '),
    ...(more > 0 ? [`và ${more} loại khác`] : []),
  ]
    .join(' ')
    .slice(0, NOTIFICATION_MAX_VARIABLE_LENGTH);
}

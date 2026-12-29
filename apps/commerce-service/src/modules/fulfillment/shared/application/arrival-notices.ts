import { Injectable } from '@nestjs/common';
import { windowText } from '../../../shared/deliveries/arrival-window';
import { dayMonthYear } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import { vietnamDate } from '../../../shared/vietnam-day';
import type { ToldTime } from '../domain/told-times';

/** Tells customers when their rings come. Sent after the commit. */
@Injectable()
export class ArrivalNotices {
  constructor(private readonly notices: Notices) {}

  /** `event`: what the times come from. The same one tells nobody twice. */
  send(event: string, told: readonly ToldTime[]): void {
    for (const time of told) {
      const window = windowText(time.arrivesAt);
      void this.notices.send({
        eventKey: `delivery:${time.deliveryId}:time:${event}`,
        notificationType:
          time.kind === 'FIRST'
            ? 'DELIVERY_ETA_ANNOUNCED'
            : 'DELIVERY_ETA_CHANGED',
        userId: time.customerId,
        variables: {
          orderCode: time.orderCode,
          deliveryDate: dayMonthYear(vietnamDate(time.arrivesAt)),
          [time.kind === 'FIRST' ? 'timeWindow' : 'estimatedArrival']: window,
          actionPath: `/orders/${time.orderId}`,
        },
      });
    }
  }
}

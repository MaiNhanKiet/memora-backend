import type { EnqueueNotificationRequest } from '@app/contracts';
import { dayMonthYear } from '../experience-grpc/notice-text';
import { vietnamDate } from '../vietnam-day';

/** The rings are with the customer. One for an order, whoever handed them over. */
export function completedNotice(
  {
    orderId,
    orderCode,
    customerId,
  }: {
    readonly orderId: string;
    readonly orderCode: string;
    readonly customerId: string;
  },
  warrantyUntil: Date,
): EnqueueNotificationRequest {
  return {
    eventKey: `order:${orderId}:completed`,
    notificationType: 'ORDER_COMPLETED',
    userId: customerId,
    variables: {
      orderCode,
      warrantyUntil: dayMonthYear(vietnamDate(warrantyUntil)),
      actionPath: `/orders/${orderId}`,
    },
  };
}

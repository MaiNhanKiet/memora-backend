import type { EnqueueNotificationRequest } from '@app/contracts';
import type { DeliveredOrder } from './delivery-notices';

/** Rings that came back wait for their customer: for another day, or only in the store. */
export interface RingsBack {
  readonly order: DeliveredOrder;
  readonly deliveryId: string;
  /** `isStoreOnly` */
  readonly isStoreOnly: boolean;
}

/** One for each delivery that came back. Sent after the commit. */
export function rebookNotice({
  order: { orderId, orderCode, customerId },
  deliveryId,
  isStoreOnly,
}: RingsBack): EnqueueNotificationRequest {
  return {
    eventKey: `delivery:${deliveryId}:back`,
    notificationType: 'DELIVERY_REBOOK',
    userId: customerId,
    variables: {
      orderCode,
      ...(isStoreOnly && { nextStep: 'COLLECT_AT_STORE' }),
      actionPath: `/orders/${orderId}`,
    },
  };
}

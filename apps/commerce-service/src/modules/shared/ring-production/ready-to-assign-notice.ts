import type { EnqueueNotificationRequest } from '@app/contracts';

/** Asks the Managers to give a ring to a Jeweler. Each of them gets it once per ring. */
export function readyToAssignNotice({
  orderId,
  orderCode,
  ringItemId,
}: {
  readonly orderId: string;
  readonly orderCode: string;
  readonly ringItemId: string;
}): EnqueueNotificationRequest {
  return {
    eventKey: `ring:${ringItemId}:ready-to-assign`,
    notificationType: 'ORDER_DEPOSITED',
    roleCode: 'MANAGER',
    variables: {
      orderCode,
      stage: 'READY_TO_ASSIGN',
      actionPath: `/admin/orders/${orderId}`,
    },
  };
}

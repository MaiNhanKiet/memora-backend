import type { EnqueueNotificationRequest } from '@app/contracts';
import type { EndedWork } from './end-production';

/** Tells a Jeweler about new work. `at`: the same work can be taken away and come back. */
export function assignedNotice(
  { workOrderId, workOrderCode, jewelerUserId }: EndedWork,
  at: Date,
): EnqueueNotificationRequest {
  return {
    eventKey: `work-order:${workOrderId}:assigned:${at.getTime()}`,
    notificationType: 'WORK_ORDER_ASSIGNED',
    userId: jewelerUserId,
    variables: {
      workOrderNo: workOrderCode,
      actionPath: `/work-orders/${workOrderId}`,
    },
  };
}

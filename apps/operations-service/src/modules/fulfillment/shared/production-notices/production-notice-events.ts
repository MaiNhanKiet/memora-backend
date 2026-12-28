import type { Prisma } from '../../../../../generated/prisma/client';

/**
 * Production inbox notices (plan notification-realtime-push, phase 5, decision N4) go through the
 * existing fulfillment_events outbox: the row is written with the transition (or right after the
 * Commerce move) and PickupNotificationWorker sends it to Experience with retries. The dedupe key
 * is also the notification event id, so a replay never queues or sends a second notice.
 */
export type ProductionNoticeType =
  | 'ORDER_IN_PRODUCTION'
  | 'WORK_ORDER_ASSIGNED'
  | 'QC_REWORK_REQUIRED'
  /** J-BE-07: the Manager resolved a production incident of the jeweler's Work Order. */
  | 'PRODUCTION_INCIDENT_RESOLVED';

export interface ProductionNotice {
  readonly type: ProductionNoticeType;
  readonly orderId: string;
  /** `<TYPE>:<entityId>`: orderId, assignmentId, qcResultId or exceptionId. */
  readonly dedupeKey: string;
  /** Staff notices: the jeweler user id taken from the Work Order assignment. */
  readonly jewelerUserId?: string;
  readonly workOrderId?: string;
  readonly workOrderNo?: string;
}

export async function queueProductionNotice(
  db: Prisma.TransactionClient,
  notice: ProductionNotice,
): Promise<void> {
  await db.fulfillment_events.createMany({
    data: [
      {
        order_id: notice.orderId,
        event_type: notice.type,
        dedupe_key: notice.dedupeKey,
        payload_json: {
          ...(notice.jewelerUserId && { jewelerUserId: notice.jewelerUserId }),
          ...(notice.workOrderId && { workOrderId: notice.workOrderId }),
          ...(notice.workOrderNo && { workOrderNo: notice.workOrderNo }),
        },
        due_at: new Date(),
      },
    ],
    skipDuplicates: true,
  });
}

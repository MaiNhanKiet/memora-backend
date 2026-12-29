import { Injectable } from '@nestjs/common';
import { Notices } from '../experience-grpc/notices';
import type { EndedWork } from './end-production';

/** Tells a Jeweler to stop. Send it after the commit; nobody waits for a notice. */
@Injectable()
export class WithdrawnWorkNotices {
  constructor(private readonly notices: Notices) {}

  orderCancelled(work: readonly EndedWork[]): void {
    for (const item of work) {
      this.send(item, 'ORDER_CANCELLED', 'order-cancelled');
    }
  }

  /** `at`: the same work can come back and be taken away again. */
  givenToAnother(work: EndedWork, at: Date): void {
    this.send(work, 'REASSIGNED', `reassigned:${at.getTime()}`);
  }

  repairStopped(work: EndedWork): void {
    this.send(work, 'REPAIR_STOPPED', 'repair-stopped');
  }

  private send(
    { workOrderId, workOrderCode, jewelerUserId }: EndedWork,
    cause: 'REASSIGNED' | 'ORDER_CANCELLED' | 'REPAIR_STOPPED',
    event: string,
  ): void {
    void this.notices.send({
      eventKey: `work-order:${workOrderId}:${event}`,
      notificationType: 'WORK_ORDER_WITHDRAWN',
      userId: jewelerUserId,
      variables: {
        workOrderNo: workOrderCode,
        cause,
        // Reassigned work is not the Jeweler's any more: only the list opens.
        actionPath: '/work-orders',
      },
    });
  }
}

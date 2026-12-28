import { Injectable } from '@nestjs/common';
import type { EnqueueNotificationRequest } from '@app/contracts';
import { Notices } from '../../../shared/experience-grpc/notices';
import { dayMonthYear, vnd } from '../../../shared/experience-grpc/notice-text';

/** A work order after a change, for who has to hear of it. */
export interface ChangedWork {
  readonly workOrderId: string;
  readonly workOrderCode: string;
  readonly jewelerUserId: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
}

/**
 * Send them after the commit; nobody waits for a notice. `at` is part of a key when the same can happen
 * again to one work order.
 */
@Injectable()
export class ProductionNotices {
  constructor(private readonly notices: Notices) {}

  assigned(work: ChangedWork, at: Date): void {
    this.toJeweler(work, 'WORK_ORDER_ASSIGNED', `assigned:${at.getTime()}`);
  }

  issueReported(work: ChangedWork, at: Date): void {
    this.toManagers(work, 'PRODUCTION_ISSUE_REPORTED', `issue:${at.getTime()}`);
  }

  issueResolved(work: ChangedWork, note: string | undefined, at: Date): void {
    this.toJeweler(
      work,
      'PRODUCTION_INCIDENT_RESOLVED',
      `resolved:${at.getTime()}`,
      note ? { note } : {},
    );
  }

  waitsForCheck(work: ChangedWork, at: Date): void {
    this.toManagers(work, 'QC_PENDING', `check:${at.getTime()}`);
  }

  checkFailed(work: ChangedWork, checkId: string): void {
    this.toJeweler(work, 'QC_REWORK_REQUIRED', `failed:${checkId}`);
  }

  orderStarted(work: ChangedWork): void {
    this.toCustomer(work, 'ORDER_IN_PRODUCTION', 'in-production');
  }

  /** `day`: `YYYY-MM-DD`. Each day is announced once. */
  delayed(work: ChangedWork, day: string): void {
    this.toCustomer(
      work,
      'PRODUCTION_DELAYED',
      `delayed:${work.workOrderId}:${day}`,
      { expectedDate: dayMonthYear(day) },
    );
  }

  /** The work order that ended last: after a rework the order is ready once more. */
  orderReady(work: ChangedWork, remainingVnd: bigint): void {
    this.toCustomer(
      work,
      'ORDER_READY',
      `ready:${work.workOrderId}`,
      remainingVnd > 0n ? { remainingAmount: vnd(remainingVnd) } : {},
    );
  }

  private toJeweler(
    work: ChangedWork,
    notificationType: EnqueueNotificationRequest['notificationType'],
    event: string,
    variables: Record<string, string> = {},
  ): void {
    void this.notices.send({
      eventKey: `work-order:${work.workOrderId}:${event}`,
      notificationType,
      userId: work.jewelerUserId,
      variables: {
        workOrderNo: work.workOrderCode,
        ...variables,
        actionPath: `/work-orders/${work.workOrderId}`,
      },
    });
  }

  private toManagers(
    work: ChangedWork,
    notificationType: EnqueueNotificationRequest['notificationType'],
    event: string,
  ): void {
    void this.notices.send({
      eventKey: `work-order:${work.workOrderId}:${event}`,
      notificationType,
      roleCode: 'MANAGER',
      variables: {
        workOrderNo: work.workOrderCode,
        actionPath: `/admin/production/work-orders/${work.workOrderId}`,
      },
    });
  }

  private toCustomer(
    work: ChangedWork,
    notificationType: EnqueueNotificationRequest['notificationType'],
    event: string,
    variables: Record<string, string> = {},
  ): void {
    void this.notices.send({
      eventKey: `order:${work.orderId}:${event}`,
      notificationType,
      userId: work.customerId,
      variables: {
        orderCode: work.orderCode,
        ...variables,
        actionPath: `/orders/${work.orderId}`,
      },
    });
  }
}

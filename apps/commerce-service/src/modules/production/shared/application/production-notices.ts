import { Injectable } from '@nestjs/common';
import type { EnqueueNotificationRequest } from '@app/contracts';
import { Notices } from '../../../shared/experience-grpc/notices';
import { assignedNotice } from '../../../shared/ring-production/assigned-notice';
import { readyToAssignNotice } from '../../../shared/ring-production/ready-to-assign-notice';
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

/** A claim after its work order changed it. */
export interface RepairedClaim {
  readonly id: string;
  readonly code: string;
  readonly requesterId: string;
  /** What the customer pays before the ring is handed back. */
  readonly amountVnd: bigint;
  /** A new ring instead of the old one. */
  readonly isExchange: boolean;
  readonly updatedAt: Date;
}

/**
 * Send them after the commit; nobody waits for a notice. `at` is part of a key when the same can happen
 * again to one work order.
 */
@Injectable()
export class ProductionNotices {
  constructor(private readonly notices: Notices) {}

  assigned(work: ChangedWork, at: Date): void {
    void this.notices.send(assignedNotice(work, at));
  }

  /** Nobody was found for it: a Manager has to look. */
  waitsForJeweler(ring: Parameters<typeof readyToAssignNotice>[0]): void {
    void this.notices.send(readyToAssignNotice(ring));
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

  repairReady(claim: RepairedClaim): void {
    this.toClaimant(claim, 'CLAIM_SERVICE_READY', 'service-ready', {
      ...(claim.amountVnd > 0n && { feeAmount: vnd(claim.amountVnd) }),
      ...(claim.isExchange && { work: 'EXCHANGE' }),
    });
  }

  /** `day`: `YYYY-MM-DD`. */
  repairMoved(claim: RepairedClaim, day: string): void {
    this.toClaimant(claim, 'CLAIM_ETA_CHANGED', 'moved', {
      expectedDate: dayMonthYear(day),
    });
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

  private toClaimant(
    { id, code, requesterId, updatedAt }: RepairedClaim,
    notificationType: EnqueueNotificationRequest['notificationType'],
    event: string,
    variables: Record<string, string> = {},
  ): void {
    void this.notices.send({
      eventKey: `claim:${id}:${event}:${updatedAt.getTime()}`,
      notificationType,
      userId: requesterId,
      variables: {
        claimNo: code,
        ...variables,
        actionPath: `/claims/${id}`,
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

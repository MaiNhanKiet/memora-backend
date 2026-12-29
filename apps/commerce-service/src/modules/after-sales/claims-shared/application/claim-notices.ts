import { Injectable } from '@nestjs/common';
import type { ClaimStartBlock, NotificationType } from '@app/contracts';
import { workingDayAfter } from '../../../shared/claims/working-days';
import { dayMonthYear, vnd } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import { assignedNotice } from '../../../shared/ring-production/assigned-notice';
import type { EndedWork } from '../../../shared/ring-production/end-production';
import { vietnamDate } from '../../../shared/vietnam-day';
import { amountOf, daysOf } from '../domain/claim-change';
import { isEscalated, type StoredClaim } from '../domain/stored-claim';

/** A list of services longer than this is counted instead. A variable holds 500 characters. */
const SOLUTION_LENGTH = 200;

/** Its ring is ready. */
export interface WaitingClaim {
  readonly id: string;
  readonly code: string;
  readonly requesterId: string;
  readonly openFeeVnd?: bigint;
  readonly since: Date;
}

/** Sent after the commit, once for each change. No serial number, no phone and no code in them. */
@Injectable()
export class ClaimNotices {
  constructor(private readonly notices: Notices) {}

  received(claim: StoredClaim): void {
    this.toRequester(claim, 'CLAIM_RECEIVED', 'received');
  }

  /** It is the turn of the store. An escalated claim is for the Manager. */
  toStore(
    claim: StoredClaim,
    news: 'NEW' | 'ANSWERED' | 'AGREED' | 'REFUSED',
  ): void {
    this.toStaff(
      claim,
      isEscalated(claim) ? 'MANAGER' : 'STORE_STAFF',
      'CLAIM_SUBMITTED',
      `store-${news.toLowerCase()}`,
      { news },
    );
  }

  actionNeeded(claim: StoredClaim, task: 'ADD_INFO' | 'BRING_RING'): void {
    this.toRequester(claim, 'CLAIM_ACTION_NEEDED', 'action', { task });
  }

  proposed(claim: StoredClaim, holidays: readonly string[]): void {
    const { lines, received, updatedAt } = claim;
    const days = daysOf(lines);
    this.toRequester(claim, 'CLAIM_DECISION_READY', 'proposed', {
      decision: 'PROPOSED',
      solution: solutionOf(claim),
      feeAmount: vnd(amountOf(lines)),
      ...(received
        ? {
            expectedDate: dayMonthYear(
              workingDayAfter(vietnamDate(updatedAt), days, holidays),
            ),
          }
        : { workingDays: String(days) }),
    });
  }

  rejected(claim: StoredClaim): void {
    this.toRequester(claim, 'CLAIM_DECISION_READY', 'rejected', {
      decision: 'REJECTED',
    });
  }

  closed(claim: StoredClaim): void {
    this.toRequester(claim, 'CLAIM_CLOSED', 'closed');
  }

  escalated(claim: StoredClaim): void {
    this.toStaff(claim, 'MANAGER', 'CLAIM_ESCALATED', 'escalated');
  }

  /** `dueAt`: once for each due time. */
  overdue(claim: Pick<StoredClaim, 'id' | 'code'>, dueAt: Date): void {
    this.toStaff(
      { ...claim, updatedAt: dueAt },
      'MANAGER',
      'CLAIM_OVERDUE',
      'overdue',
    );
  }

  /** `since`: a ring that is ready again is waited for from the start. */
  remindPickup(claim: WaitingClaim, day: number): void {
    const { id, code, requesterId, openFeeVnd, since } = claim;
    void this.notices.send({
      eventKey: keyOf({ id, updatedAt: since }, `pickup-${day}`),
      notificationType: 'PICKUP_REMINDER',
      userId: requesterId,
      variables: {
        claimNo: code,
        reminderDay: String(day),
        ...(openFeeVnd !== undefined && { feeAmount: vnd(openFeeVnd) }),
        actionPath: `/claims/${id}`,
      },
    });
  }

  notCollected({ id, code, since }: WaitingClaim): void {
    this.toStaff(
      { id, code, updatedAt: since },
      'MANAGER',
      'CLAIM_OVERDUE',
      'not-collected',
      { cause: 'NOT_COLLECTED' },
    );
  }

  workAssigned(work: EndedWork, at: Date): void {
    void this.notices.send(assignedNotice(work, at));
  }

  /** The repair is agreed and cannot start. The caller tells each reason once. */
  workWaits(
    claim: Pick<StoredClaim, 'id' | 'code'>,
    cause: ClaimStartBlock,
    at: Date,
  ): void {
    this.toStaff(
      { ...claim, updatedAt: at },
      'MANAGER',
      'CLAIM_OVERDUE',
      `waits-${cause.toLowerCase()}`,
      { cause },
    );
  }

  private toRequester(
    claim: StoredClaim,
    notificationType: NotificationType,
    what: string,
    variables: Record<string, string> = {},
  ): void {
    void this.notices.send({
      eventKey: keyOf(claim, what),
      notificationType,
      userId: claim.requester.userId,
      variables: {
        claimNo: claim.code,
        ...variables,
        actionPath: `/claims/${claim.id}`,
      },
    });
  }

  private toStaff(
    claim: Pick<StoredClaim, 'id' | 'code' | 'updatedAt'>,
    roleCode: 'MANAGER' | 'STORE_STAFF',
    notificationType: NotificationType,
    what: string,
    variables: Record<string, string> = {},
  ): void {
    void this.notices.send({
      eventKey: keyOf(claim, what),
      notificationType,
      roleCode,
      variables: {
        claimNo: claim.code,
        ...variables,
        actionPath: `/admin/claims/${claim.id}`,
      },
    });
  }
}

/** The same step can come again in one claim, so the moment is a part of the name. */
function keyOf(
  { id, updatedAt }: Pick<StoredClaim, 'id' | 'updatedAt'>,
  what: string,
): string {
  return `claim:${id}:${what}:${updatedAt.getTime()}`;
}

function solutionOf({ resolution, lines }: StoredClaim): string {
  if (resolution === 'RETURN_AS_IS') return 'trả lại nhẫn như hiện trạng';
  const names = lines.map(({ serviceName }) => serviceName).join(', ');
  return names.length > SOLUTION_LENGTH ? `${lines.length} dịch vụ` : names;
}

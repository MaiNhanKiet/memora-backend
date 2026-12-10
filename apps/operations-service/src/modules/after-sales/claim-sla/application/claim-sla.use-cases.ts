import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  BusinessHoliday,
  ClaimSlaMilestone,
  CreateBusinessHolidayRequest,
  DeleteBusinessHolidayRequest,
  ListBusinessHolidaysRequest,
  ClaimTargetCompletion,
  PauseClaimSlaRequest,
  ResumeClaimSlaRequest,
  UpdateClaimTargetCompletionRequest,
} from '@app/contracts';
import { parseTargetCompletion } from '../../claims/domain/claim-resolution.policy';
import {
  SCHEDULED_DELIVERIES,
  type ScheduledDeliveries,
} from '../../../fulfillment/appointments/application/scheduled-deliveries.port';
import { isValidDateKey } from '../domain/business-calendar';
import {
  SLA_PAUSE_REASON_MAX,
  canPause,
  isClaimSlaMilestone,
  resumeMilestone,
} from '../domain/claim-sla.policy';
import { toClaimSla } from '../domain/claim-sla.view';
import { ClaimSlaReason } from './claim-sla.errors';
import {
  CLAIM_SLA_REPOSITORY,
  type ClaimSlaRepository,
  type StoredBusinessHoliday,
  type StoredSlaMilestone,
} from './claim-sla.repository';

const HOLIDAY_NAME_MAX = 150;

function toMilestone(row: StoredSlaMilestone): ClaimSlaMilestone {
  const [view] = toClaimSla([row], 'OPEN').milestones;
  if (view === undefined) {
    throw new NotFoundException(ClaimSlaReason.SLA_MILESTONE_NOT_FOUND);
  }
  return view;
}

function toHoliday(row: StoredBusinessHoliday): BusinessHoliday {
  return {
    id: row.id,
    date: row.date,
    name: row.name,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
  };
}

/** L3 (pause and resume) and L5 (holidays). The Gateway has already required CLAIM_DECIDE. */
@Injectable()
export class ClaimSlaUseCases {
  constructor(
    @Inject(CLAIM_SLA_REPOSITORY)
    private readonly repository: ClaimSlaRepository,
    @Inject(SCHEDULED_DELIVERIES)
    private readonly deliveries: ScheduledDeliveries,
  ) {}

  async pause(
    request: PauseClaimSlaRequest,
    userId: string,
    now: Date = new Date(),
  ): Promise<ClaimSlaMilestone> {
    const reason = request.reason?.trim() ?? '';
    if (reason.length < 1 || reason.length > SLA_PAUSE_REASON_MAX) {
      throw new BadRequestException(ClaimSlaReason.SLA_PAUSE_REASON_INVALID);
    }
    const row = await this.load(request.claimId, request.milestone);
    this.assertPausable(row);
    const applied = await this.repository.pause({
      milestoneId: row.id,
      claimId: row.claimId,
      milestone: row.milestone,
      userId,
      reason,
      now,
    });
    if (!applied) {
      // The row changed between the read and the write: report what it is now.
      this.assertPausable(await this.load(request.claimId, request.milestone));
      throw new ConflictException(ClaimSlaReason.SLA_ALREADY_PAUSED);
    }
    return toMilestone(await this.load(request.claimId, request.milestone));
  }

  async resume(
    request: ResumeClaimSlaRequest,
    userId: string,
    now: Date = new Date(),
  ): Promise<ClaimSlaMilestone> {
    const row = await this.load(request.claimId, request.milestone);
    if (row.metAt !== undefined) {
      throw new ConflictException(ClaimSlaReason.SLA_MILESTONE_MET);
    }
    if (row.pausedAt === undefined) {
      throw new ConflictException(ClaimSlaReason.SLA_NOT_PAUSED);
    }
    const resumed = resumeMilestone(row, now);
    const applied = await this.repository.resume({
      milestoneId: row.id,
      claimId: row.claimId,
      milestone: row.milestone,
      userId,
      now,
      expectedPausedAt: row.pausedAt,
      dueAt: resumed.dueAt,
      pausedTotalMs: resumed.pausedTotalMs,
      overdueAt: resumed.overdueAt,
    });
    if (!applied) throw new ConflictException(ClaimSlaReason.SLA_NOT_PAUSED);
    return toMilestone(await this.load(request.claimId, request.milestone));
  }

  /** Manager changes the target completion set by the work decision (reason required, audited). */
  async updateTargetCompletion(
    request: UpdateClaimTargetCompletionRequest,
    userId: string,
    now: Date = new Date(),
  ): Promise<ClaimTargetCompletion> {
    const reason = request.reason?.trim() ?? '';
    if (reason.length < 1 || reason.length > SLA_PAUSE_REASON_MAX) {
      throw new BadRequestException(ClaimSlaReason.SLA_PAUSE_REASON_INVALID);
    }
    if (!isUUID(request.claimId) || !isUUID(request.requestId)) {
      throw new BadRequestException(ClaimSlaReason.CLAIM_NOT_FOUND);
    }
    const targetCompletionAt = parseTargetCompletion(
      request.targetCompletionAt?.trim(),
      now,
    );
    if (targetCompletionAt === undefined) {
      throw new BadRequestException(
        ClaimSlaReason.CLAIM_TARGET_COMPLETION_INVALID,
      );
    }
    const claimId = request.claimId.toLowerCase();
    const outcome = await this.repository.updateTargetCompletion({
      claimId,
      requestId: request.requestId.toLowerCase(),
      userId,
      targetCompletionAt,
      reason,
      now,
    });
    switch (outcome.kind) {
      case 'CLAIM_NOT_FOUND':
        throw new NotFoundException(ClaimSlaReason.CLAIM_NOT_FOUND);
      case 'CLAIM_NOT_OPEN':
        throw new ConflictException(ClaimSlaReason.CLAIM_NOT_OPEN);
      case 'NOT_SET':
        throw new ConflictException(
          ClaimSlaReason.CLAIM_TARGET_COMPLETION_NOT_SET,
        );
      case 'MILESTONE_MET':
        throw new ConflictException(ClaimSlaReason.SLA_MILESTONE_MET);
      case 'REQUEST_ID_IN_USE':
        throw new ConflictException(ClaimSlaReason.REQUEST_ID_IN_USE);
    }
    const completion = await this.repository.findMilestone(
      claimId,
      'COMPLETION',
    );
    return {
      claimId,
      targetCompletionAt: outcome.targetCompletionAt.toISOString(),
      ...(completion !== undefined && { completion: toMilestone(completion) }),
    };
  }

  async listHolidays(request: ListBusinessHolidaysRequest) {
    if (
      request.year !== undefined &&
      (!Number.isInteger(request.year) ||
        request.year < 2000 ||
        request.year > 2100)
    ) {
      throw new BadRequestException(ClaimSlaReason.HOLIDAY_INVALID);
    }
    const rows = await this.repository.listHolidays(request.year);
    return { items: rows.map(toHoliday) };
  }

  async createHoliday(
    request: CreateBusinessHolidayRequest,
    userId: string,
  ): Promise<BusinessHoliday> {
    const name = request.name?.trim() ?? '';
    if (
      !isValidDateKey(request.date ?? '') ||
      name.length < 1 ||
      name.length > HOLIDAY_NAME_MAX
    ) {
      throw new BadRequestException(ClaimSlaReason.HOLIDAY_INVALID);
    }
    const created = await this.repository.createHoliday(
      request.date,
      name,
      userId,
    );
    if (created === undefined) {
      throw new ConflictException(ClaimSlaReason.HOLIDAY_EXISTS);
    }
    // B4/B5: the holiday is created even when home deliveries are booked on that date. They are
    // not cancelled; the response lists them so the Manager can move them. B7: Store-pickup
    // appointments on that date are listed the same way and kept.
    const affectedOrderIds = await this.deliveries.orderIdsOn(created.date);
    const affectedPickupOrderIds = await this.deliveries.pickupOrderIdsOn(
      created.date,
    );
    return {
      ...toHoliday(created),
      deliveryImpact: {
        affectedDeliveryCount: affectedOrderIds.length,
        affectedOrderIds,
        affectedPickupCount: affectedPickupOrderIds.length,
        affectedPickupOrderIds,
      },
    };
  }

  async deleteHoliday(request: DeleteBusinessHolidayRequest) {
    const hasId = request.id !== undefined && request.id !== '';
    const hasDate = request.date !== undefined && request.date !== '';
    if (hasId === hasDate) {
      throw new BadRequestException(ClaimSlaReason.HOLIDAY_INVALID);
    }
    let by: { id: string } | { date: string };
    if (hasId && request.id !== undefined) {
      if (!isUUID(request.id)) {
        throw new BadRequestException(ClaimSlaReason.HOLIDAY_INVALID);
      }
      by = { id: request.id.toLowerCase() };
    } else if (request.date !== undefined && isValidDateKey(request.date)) {
      by = { date: request.date };
    } else {
      throw new BadRequestException(ClaimSlaReason.HOLIDAY_INVALID);
    }
    const removed = await this.repository.deleteHoliday(by);
    if (removed === undefined) {
      throw new NotFoundException(ClaimSlaReason.HOLIDAY_NOT_FOUND);
    }
    return { id: removed.id, date: removed.date };
  }

  private assertPausable(row: StoredSlaMilestone): void {
    const check = canPause(row);
    if (check === 'MET') {
      throw new ConflictException(ClaimSlaReason.SLA_MILESTONE_MET);
    }
    if (check === 'ALREADY_PAUSED') {
      throw new ConflictException(ClaimSlaReason.SLA_ALREADY_PAUSED);
    }
  }

  private async load(
    claimId: string,
    milestone: string,
  ): Promise<StoredSlaMilestone> {
    if (!isUUID(claimId)) {
      throw new BadRequestException('Invalid claim identifier');
    }
    if (!isClaimSlaMilestone(milestone)) {
      throw new BadRequestException(ClaimSlaReason.SLA_INVALID_MILESTONE);
    }
    const row = await this.repository.findMilestone(
      claimId.toLowerCase(),
      milestone,
    );
    if (row === undefined) {
      throw new NotFoundException(ClaimSlaReason.SLA_MILESTONE_NOT_FOUND);
    }
    return row;
  }
}

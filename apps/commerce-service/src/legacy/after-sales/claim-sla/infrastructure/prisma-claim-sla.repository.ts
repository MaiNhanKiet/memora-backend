import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { objectData } from '../../claims/infrastructure/prisma-claim-intake.repository';
import type {
  ClaimSlaRepository,
  NewSlaMilestone,
  SlaPauseCommand,
  SlaResumeCommand,
  SlaScanClaim,
  SlaScanPatch,
  StoredBusinessHoliday,
  StoredSlaMilestone,
  TargetCompletionCommand,
  TargetCompletionOutcome,
} from '../application/claim-sla.repository';
import {
  isCompletionReached,
  isTerminalStatus,
} from '../domain/claim-sla.policy';

const NOT_OPEN_STATUSES = ['DRAFT', 'CLOSED', 'REJECTED', 'CANCELLED'];

interface MilestoneRow {
  id: string;
  claim_id: string;
  milestone: string;
  started_at: Date;
  due_at: Date;
  met_at: Date | null;
  overdue_at: Date | null;
  paused_at: Date | null;
  paused_total_ms: bigint;
  pause_reason: string | null;
  owner_notified_at: Date | null;
  managers_notified_at: Date | null;
}

export function toStoredMilestone(row: MilestoneRow): StoredSlaMilestone {
  return {
    id: row.id,
    claimId: row.claim_id,
    milestone: row.milestone,
    startedAt: row.started_at,
    dueAt: row.due_at,
    metAt: row.met_at ?? undefined,
    overdueAt: row.overdue_at ?? undefined,
    pausedAt: row.paused_at ?? undefined,
    pausedTotalMs: Number(row.paused_total_ms),
    pauseReason: row.pause_reason ?? undefined,
    ownerNotifiedAt: row.owner_notified_at ?? undefined,
    managersNotifiedAt: row.managers_notified_at ?? undefined,
  };
}

function dateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function toHoliday(row: {
  id: string;
  holiday_date: Date;
  name: string;
  created_by_user_id: string;
  created_at: Date;
}): StoredBusinessHoliday {
  return {
    id: row.id,
    date: dateKey(row.holiday_date),
    name: row.name,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

@Injectable()
export class PrismaClaimSlaRepository implements ClaimSlaRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async listHolidayDates(): Promise<Set<string>> {
    const rows = await this.prisma.business_holidays.findMany({
      select: { holiday_date: true },
    });
    return new Set(rows.map((row) => dateKey(row.holiday_date)));
  }

  async listHolidays(year: number | undefined) {
    const rows = await this.prisma.business_holidays.findMany({
      where:
        year === undefined
          ? undefined
          : {
              holiday_date: {
                gte: new Date(Date.UTC(year, 0, 1)),
                lt: new Date(Date.UTC(year + 1, 0, 1)),
              },
            },
      orderBy: { holiday_date: 'asc' },
    });
    return rows.map(toHoliday);
  }

  async createHoliday(date: string, name: string, userId: string) {
    try {
      const row = await this.prisma.business_holidays.create({
        data: {
          holiday_date: new Date(`${date}T00:00:00.000Z`),
          name,
          created_by_user_id: userId,
        },
      });
      return toHoliday(row);
    } catch (error: unknown) {
      if (isUniqueViolation(error)) return undefined;
      throw error;
    }
  }

  async deleteHoliday(by: { readonly id: string } | { readonly date: string }) {
    const where =
      'id' in by
        ? { id: by.id }
        : { holiday_date: new Date(`${by.date}T00:00:00.000Z`) };
    const row = await this.prisma.business_holidays.findUnique({ where });
    if (row === null) return undefined;
    // A parallel delete of the same row is not an error: the goal state is reached.
    await this.prisma.business_holidays.deleteMany({ where: { id: row.id } });
    return toHoliday(row);
  }

  async listOpenClaims(
    afterClaimId: string | undefined,
    limit: number,
  ): Promise<SlaScanClaim[]> {
    const rows = await this.prisma.claims.findMany({
      where: {
        status: { notIn: NOT_OPEN_STATUSES },
        submitted_at: { not: null },
        ...(afterClaimId === undefined ? {} : { id: { gt: afterClaimId } }),
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: {
        id: true,
        claim_no: true,
        status: true,
        submitted_at: true,
        target_completion_at: true,
        assigned_manager_id: true,
        claim_events: {
          where: { event_type: { in: ['STATUS_CHANGED', 'MANAGER_DECISION'] } },
          orderBy: [{ occurred_at: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            event_type: true,
            from_status: true,
            to_status: true,
            decision_code: true,
            occurred_at: true,
            metadata_json: true,
          },
        },
        claim_sla_milestones: true,
      },
    });
    return rows.map((row) => ({
      claimId: row.id,
      claimNo: row.claim_no,
      status: row.status,
      submittedAt: row.submitted_at ?? undefined,
      targetCompletionAt: row.target_completion_at ?? undefined,
      assignedManagerId: row.assigned_manager_id ?? undefined,
      events: row.claim_events.map((event) => ({
        eventId: event.id,
        eventType: event.event_type,
        fromStatus: event.from_status ?? undefined,
        toStatus: event.to_status ?? undefined,
        decisionCode: event.decision_code ?? undefined,
        occurredAt: event.occurred_at,
        isProposal: objectData(event.metadata_json)?.proposal === true,
      })),
      milestones: row.claim_sla_milestones.map(toStoredMilestone),
    }));
  }

  async insertMilestones(rows: readonly NewSlaMilestone[]): Promise<void> {
    await this.prisma.claim_sla_milestones.createMany({
      data: rows.map((row) => ({
        claim_id: row.claimId,
        milestone: row.milestone,
        started_at: row.startedAt,
        due_at: row.dueAt,
        met_at: row.metAt ?? null,
        overdue_at: row.overdueAt ?? null,
      })),
      // A concurrent scan may have created the same (claim, milestone): keep the first one.
      skipDuplicates: true,
    });
  }

  async patchMilestone(id: string, patch: SlaScanPatch): Promise<void> {
    const met = patch.metAt !== undefined;
    await this.prisma.claim_sla_milestones.updateMany({
      where: { id, met_at: null, ...(met ? {} : { paused_at: null }) },
      data: {
        ...(patch.startedAt && { started_at: patch.startedAt }),
        ...(patch.dueAt && { due_at: patch.dueAt }),
        ...(patch.overdueAt !== undefined && { overdue_at: patch.overdueAt }),
        // Met while paused: the pause ends with the milestone.
        ...(met && { met_at: patch.metAt, paused_at: null }),
        updated_at: new Date(),
      },
    });
  }

  async markNotified(
    id: string,
    level: 'OWNER' | 'MANAGERS',
    at: Date,
  ): Promise<void> {
    await this.prisma.claim_sla_milestones.updateMany({
      where:
        level === 'OWNER'
          ? { id, owner_notified_at: null }
          : { id, managers_notified_at: null },
      data:
        level === 'OWNER'
          ? { owner_notified_at: at }
          : { managers_notified_at: at },
    });
  }

  async findMilestone(claimId: string, milestone: string) {
    const row = await this.prisma.claim_sla_milestones.findUnique({
      where: {
        claim_id_milestone: {
          claim_id: claimId,
          milestone,
        },
      },
    });
    return row === null ? undefined : toStoredMilestone(row);
  }

  pause(command: SlaPauseCommand): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.claim_sla_milestones.updateMany({
        where: { id: command.milestoneId, met_at: null, paused_at: null },
        data: {
          paused_at: command.now,
          pause_reason: command.reason,
          paused_by_user_id: command.userId,
          updated_at: command.now,
        },
      });
      if (changed.count !== 1) return false;
      await tx.claim_events.create({
        data: {
          claim_id: command.claimId,
          event_type: 'SLA_PAUSED',
          actor_user_id: command.userId,
          reason: command.reason,
          occurred_at: command.now,
          metadata_json: { milestone: command.milestone },
        },
      });
      return true;
    });
  }

  resume(command: SlaResumeCommand): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.claim_sla_milestones.updateMany({
        where: {
          id: command.milestoneId,
          met_at: null,
          paused_at: command.expectedPausedAt,
        },
        data: {
          paused_at: null,
          due_at: command.dueAt,
          paused_total_ms: BigInt(command.pausedTotalMs),
          overdue_at: command.overdueAt ?? null,
          updated_at: command.now,
        },
      });
      if (changed.count !== 1) return false;
      const metadata: Prisma.InputJsonObject = {
        milestone: command.milestone,
        pausedAt: command.expectedPausedAt.toISOString(),
        dueAt: command.dueAt.toISOString(),
        pausedTotalMs: command.pausedTotalMs,
      };
      await tx.claim_events.create({
        data: {
          claim_id: command.claimId,
          event_type: 'SLA_RESUMED',
          actor_user_id: command.userId,
          occurred_at: command.now,
          metadata_json: metadata,
        },
      });
      return true;
    });
  }

  updateTargetCompletion(
    command: TargetCompletionCommand,
  ): Promise<TargetCompletionOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM after_sales.claims WHERE id = ${command.claimId}::uuid FOR UPDATE`;
      if (locked.length === 0) return { kind: 'CLAIM_NOT_FOUND' };
      const to = command.targetCompletionAt.toISOString();
      const previous = await tx.claim_events.findUnique({
        where: { id: command.requestId },
      });
      if (previous !== null) {
        const meta = objectData(previous.metadata_json);
        return previous.claim_id === command.claimId &&
          previous.event_type === 'TARGET_COMPLETION_CHANGED' &&
          previous.reason === command.reason &&
          meta?.to === to
          ? { kind: 'UPDATED', targetCompletionAt: command.targetCompletionAt }
          : { kind: 'REQUEST_ID_IN_USE' };
      }
      const claim = await tx.claims.findUniqueOrThrow({
        where: { id: command.claimId },
        select: { status: true, target_completion_at: true },
      });
      if (isTerminalStatus(claim.status) || isCompletionReached(claim.status))
        return { kind: 'CLAIM_NOT_OPEN' };
      if (claim.target_completion_at === null) return { kind: 'NOT_SET' };
      const milestone = await tx.claim_sla_milestones.findUnique({
        where: {
          claim_id_milestone: {
            claim_id: command.claimId,
            milestone: 'COMPLETION',
          },
        },
      });
      if (milestone?.met_at) return { kind: 'MILESTONE_MET' };
      await tx.claims.update({
        where: { id: command.claimId },
        data: {
          target_completion_at: command.targetCompletionAt,
          updated_at: command.now,
        },
      });
      // Paused rows keep their frozen due time; the scan recomputes it after resume.
      if (milestone && milestone.paused_at === null) {
        const dueAt = new Date(
          command.targetCompletionAt.getTime() +
            Number(milestone.paused_total_ms),
        );
        await tx.claim_sla_milestones.update({
          where: { id: milestone.id },
          data: {
            due_at: dueAt,
            overdue_at:
              dueAt.getTime() > command.now.getTime()
                ? null
                : (milestone.overdue_at ?? command.now),
            updated_at: command.now,
          },
        });
      }
      await tx.claim_events.create({
        data: {
          id: command.requestId,
          claim_id: command.claimId,
          event_type: 'TARGET_COMPLETION_CHANGED',
          actor_user_id: command.userId,
          reason: command.reason,
          occurred_at: command.now,
          metadata_json: {
            from: claim.target_completion_at.toISOString(),
            to,
          },
        },
      });
      return {
        kind: 'UPDATED',
        targetCompletionAt: command.targetCompletionAt,
      };
    });
  }
}

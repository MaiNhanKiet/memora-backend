import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CLAIM_SLA_NOTIFIER,
  CLAIM_SLA_QUOTES,
  CLAIM_SLA_RECIPIENTS,
  type ClaimSlaNotifier,
  type ClaimSlaQuotes,
  type ClaimSlaRecipients,
} from './claim-sla.ports';
import {
  CLAIM_SLA_REPOSITORY,
  type ClaimSlaRepository,
  type NewSlaMilestone,
  type SlaScanClaim,
  type SlaScanPatch,
  type StoredSlaMilestone,
} from './claim-sla.repository';
import {
  deriveMilestones,
  escalationsDue,
  isCompletionReached,
  type DerivedMilestone,
} from '../domain/claim-sla.policy';

export const SLA_SCAN_BATCH_SIZE = 200;

export interface ClaimSlaScanSummary {
  readonly claims: number;
  readonly created: number;
  readonly updated: number;
  readonly notified: number;
  readonly failedClaims: number;
}

/**
 * L6: derives the milestones of every open claim from its own data, flags the overdue ones and
 * escalates by email. Idempotent: a second run with the same data writes and sends nothing.
 * It never closes a claim and never edits an event or a claim timestamp.
 */
@Injectable()
export class ClaimSlaScanUseCase {
  private readonly logger = new Logger(ClaimSlaScanUseCase.name);

  constructor(
    @Inject(CLAIM_SLA_REPOSITORY)
    private readonly repository: ClaimSlaRepository,
    @Inject(CLAIM_SLA_QUOTES) private readonly quotes: ClaimSlaQuotes,
    @Inject(CLAIM_SLA_RECIPIENTS)
    private readonly recipients: ClaimSlaRecipients,
    @Inject(CLAIM_SLA_NOTIFIER) private readonly notifier: ClaimSlaNotifier,
  ) {}

  async run(now: Date = new Date()): Promise<ClaimSlaScanSummary> {
    const holidays = await this.repository.listHolidayDates();
    const total = {
      claims: 0,
      created: 0,
      updated: 0,
      notified: 0,
      failedClaims: 0,
    };
    let cursor: string | undefined;
    for (;;) {
      const batch = await this.repository.listOpenClaims(
        cursor,
        SLA_SCAN_BATCH_SIZE,
      );
      for (const claim of batch) {
        total.claims += 1;
        try {
          const result = await this.scanClaim(claim, holidays, now);
          total.created += result.created;
          total.updated += result.updated;
          total.notified += result.notified;
        } catch (error: unknown) {
          total.failedClaims += 1;
          this.logger.warn(
            `Claim SLA scan failed for ${claim.claimId}: ${error instanceof Error ? error.name : 'unknown'}`,
          );
        }
      }
      if (batch.length < SLA_SCAN_BATCH_SIZE) break;
      cursor = batch[batch.length - 1]?.claimId;
    }
    return total;
  }

  private async scanClaim(
    claim: SlaScanClaim,
    holidays: ReadonlySet<string>,
    now: Date,
  ) {
    const existing = new Map(
      claim.milestones.map((row) => [row.milestone, row] as const),
    );
    const derived = deriveMilestones(
      {
        status: claim.status,
        submittedAt: claim.submittedAt,
        targetCompletionAt: claim.targetCompletionAt,
        events: claim.events,
        serviceQuoteIssued: false,
      },
      holidays,
    );
    const inserts: NewSlaMilestone[] = [];
    // Row state after this scan, used for the escalation step.
    const state = new Map<string, StoredSlaMilestone>(existing);
    let updated = 0;
    for (const item of derived) {
      const row = existing.get(item.milestone);
      const metAt = await this.resolveMetAt(item, row, claim, now);
      if (row === undefined) {
        const dueAt = item.baseDueAt;
        const insert: NewSlaMilestone = {
          claimId: claim.claimId,
          milestone: item.milestone,
          startedAt: item.startedAt,
          dueAt,
          metAt,
          overdueAt:
            metAt === undefined && now.getTime() > dueAt.getTime()
              ? now
              : undefined,
        };
        inserts.push(insert);
        continue;
      }
      const patch = this.patchFor(row, item, metAt, now);
      if (patch === undefined) continue;
      await this.repository.patchMilestone(row.id, patch);
      updated += 1;
      state.set(item.milestone, applyPatch(row, patch));
    }
    if (inserts.length > 0) await this.repository.insertMilestones(inserts);

    const notified = await this.escalate(
      claim,
      [...state.values()],
      holidays,
      now,
    );
    return { created: inserts.length, updated, notified };
  }

  /** The time the milestone was met, or undefined while it is open. */
  private async resolveMetAt(
    item: DerivedMilestone,
    row: StoredSlaMilestone | undefined,
    claim: SlaScanClaim,
    now: Date,
  ): Promise<Date | undefined> {
    if (row?.metAt !== undefined) return row.metAt;
    if (item.metAt !== undefined) return item.metAt;
    if (item.milestone === 'COMPLETION') {
      return isCompletionReached(claim.status) ? now : undefined;
    }
    if (item.milestone === 'QUOTE' && item.decisionEventId !== undefined) {
      try {
        return (await this.quotes.isQuoteIssued(
          claim.claimId,
          item.decisionEventId,
        ))
          ? now
          : undefined;
      } catch (error: unknown) {
        // Commerce unavailable: keep the milestone open, the next run asks again.
        this.logger.warn(
          `Quote status unavailable for claim ${claim.claimId}: ${error instanceof Error ? error.name : 'unknown'}`,
        );
        return undefined;
      }
    }
    return undefined;
  }

  private patchFor(
    row: StoredSlaMilestone,
    item: DerivedMilestone,
    metAt: Date | undefined,
    now: Date,
  ): SlaScanPatch | undefined {
    if (row.metAt !== undefined) return undefined;
    const patch: {
      startedAt?: Date;
      dueAt?: Date;
      metAt?: Date;
      overdueAt?: Date | null;
    } = {};
    const restarted = row.startedAt.getTime() !== item.startedAt.getTime();
    if (restarted) patch.startedAt = item.startedAt;
    // While paused the due time is frozen; resume adds the paused time back.
    const dueAt =
      row.pausedAt === undefined
        ? new Date(item.baseDueAt.getTime() + row.pausedTotalMs)
        : row.dueAt;
    if (dueAt.getTime() !== row.dueAt.getTime()) patch.dueAt = dueAt;
    if (metAt !== undefined) {
      patch.metAt = metAt;
    } else if (row.pausedAt === undefined) {
      const overdue = now.getTime() > dueAt.getTime();
      if (overdue && row.overdueAt === undefined) patch.overdueAt = now;
      if (!overdue && row.overdueAt !== undefined) patch.overdueAt = null;
    }
    return Object.keys(patch).length === 0 ? undefined : patch;
  }

  private async escalate(
    claim: SlaScanClaim,
    rows: readonly StoredSlaMilestone[],
    holidays: ReadonlySet<string>,
    now: Date,
  ): Promise<number> {
    let sent = 0;
    for (const row of rows) {
      const levels = escalationsDue(
        {
          dueAt: row.dueAt,
          metAt: row.metAt,
          pausedAt: row.pausedAt,
          overdueAt: row.overdueAt,
          ownerNotifiedAt: row.ownerNotifiedAt,
          managersNotifiedAt: row.managersNotifiedAt,
          hasOwner: claim.assignedManagerId !== undefined,
        },
        now,
        holidays,
      );
      for (const level of levels) {
        try {
          const delivered = await this.deliver(claim, row, level);
          if (!delivered) continue;
          await this.repository.markNotified(row.id, level, now);
          sent += 1;
        } catch (error: unknown) {
          // Not marked: the next run retries. The notification dedupe key keeps it single.
          this.logger.warn(
            `Claim SLA ${level} notice failed for ${claim.claimId}/${row.milestone}: ${error instanceof Error ? error.name : 'unknown'}`,
          );
        }
      }
    }
    return sent;
  }

  private async deliver(
    claim: SlaScanClaim,
    row: StoredSlaMilestone,
    level: 'OWNER' | 'MANAGERS',
  ): Promise<boolean> {
    const base = {
      level,
      claimId: claim.claimId,
      claimNo: claim.claimNo,
      milestone: row.milestone,
      dueAt: row.dueAt,
    };
    if (level === 'OWNER') {
      const ownerId = claim.assignedManagerId;
      const email =
        ownerId === undefined
          ? undefined
          : await this.recipients.ownerEmail(ownerId);
      if (ownerId === undefined || email === undefined) return false;
      await this.notifier.notifyOverdue({
        ...base,
        recipientEmail: email,
        recipientUserId: ownerId,
      });
      return true;
    }
    const emails = await this.recipients.managerEmails();
    if (emails.length === 0) return false;
    for (const email of emails) {
      await this.notifier.notifyOverdue({
        ...base,
        recipientEmail: email,
        recipientUserId: undefined,
      });
    }
    return true;
  }
}

function applyPatch(
  row: StoredSlaMilestone,
  patch: SlaScanPatch,
): StoredSlaMilestone {
  return {
    ...row,
    startedAt: patch.startedAt ?? row.startedAt,
    dueAt: patch.dueAt ?? row.dueAt,
    metAt: patch.metAt ?? row.metAt,
    pausedAt: patch.metAt !== undefined ? undefined : row.pausedAt,
    overdueAt:
      patch.overdueAt === undefined
        ? row.overdueAt
        : (patch.overdueAt ?? undefined),
  };
}

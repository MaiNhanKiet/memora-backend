import type { ClaimSlaEvent } from '../domain/claim-sla.policy';

export const CLAIM_SLA_REPOSITORY = Symbol('CLAIM_SLA_REPOSITORY');

export interface StoredSlaMilestone {
  readonly id: string;
  readonly claimId: string;
  readonly milestone: string;
  readonly startedAt: Date;
  readonly dueAt: Date;
  readonly metAt?: Date;
  readonly overdueAt?: Date;
  readonly pausedAt?: Date;
  readonly pausedTotalMs: number;
  readonly pauseReason?: string;
  readonly ownerNotifiedAt?: Date;
  readonly managersNotifiedAt?: Date;
}

export interface SlaScanClaim {
  readonly claimId: string;
  readonly claimNo: string;
  readonly status: string;
  readonly submittedAt: Date | undefined;
  readonly targetCompletionAt: Date | undefined;
  readonly assignedManagerId: string | undefined;
  readonly events: readonly ClaimSlaEvent[];
  readonly milestones: readonly StoredSlaMilestone[];
}

export interface NewSlaMilestone {
  readonly claimId: string;
  readonly milestone: string;
  readonly startedAt: Date;
  readonly dueAt: Date;
  readonly metAt: Date | undefined;
  readonly overdueAt: Date | undefined;
}

export interface SlaScanPatch {
  readonly startedAt?: Date;
  readonly dueAt?: Date;
  readonly metAt?: Date;
  /** null clears the flag. */
  readonly overdueAt?: Date | null;
}

export interface SlaPauseCommand {
  readonly milestoneId: string;
  readonly claimId: string;
  readonly milestone: string;
  readonly userId: string;
  readonly reason: string;
  readonly now: Date;
}

export interface SlaResumeCommand {
  readonly milestoneId: string;
  readonly claimId: string;
  readonly milestone: string;
  readonly userId: string;
  readonly now: Date;
  /** The paused_at the use case read; the update only applies while it is unchanged. */
  readonly expectedPausedAt: Date;
  readonly dueAt: Date;
  readonly pausedTotalMs: number;
  readonly overdueAt: Date | undefined;
}

export interface TargetCompletionCommand {
  readonly claimId: string;
  /** Idempotency key: the id of the TARGET_COMPLETION_CHANGED claim event. */
  readonly requestId: string;
  readonly userId: string;
  readonly targetCompletionAt: Date;
  readonly reason: string;
  readonly now: Date;
}

export type TargetCompletionOutcome =
  | { readonly kind: 'UPDATED'; readonly targetCompletionAt: Date }
  | {
      readonly kind:
        | 'CLAIM_NOT_FOUND'
        | 'CLAIM_NOT_OPEN'
        | 'NOT_SET'
        | 'MILESTONE_MET'
        | 'REQUEST_ID_IN_USE';
    };

export interface StoredBusinessHoliday {
  readonly id: string;
  readonly date: string;
  readonly name: string;
  readonly createdByUserId: string;
  readonly createdAt: Date;
}

export interface ClaimSlaRepository {
  /** `YYYY-MM-DD` of every configured holiday. */
  listHolidayDates(): Promise<Set<string>>;
  listHolidays(year: number | undefined): Promise<StoredBusinessHoliday[]>;
  /** Returns undefined when the date already exists. */
  createHoliday(
    date: string,
    name: string,
    userId: string,
  ): Promise<StoredBusinessHoliday | undefined>;
  deleteHoliday(
    by: { readonly id: string } | { readonly date: string },
  ): Promise<StoredBusinessHoliday | undefined>;
  /** Open claims (not DRAFT and not CLOSED/REJECTED/CANCELLED) after the cursor, by id. */
  listOpenClaims(
    afterClaimId: string | undefined,
    limit: number,
  ): Promise<SlaScanClaim[]>;
  insertMilestones(rows: readonly NewSlaMilestone[]): Promise<void>;
  /** Applies only to an unmet row (and, without metAt, only to an unpaused one). */
  patchMilestone(id: string, patch: SlaScanPatch): Promise<void>;
  markNotified(
    id: string,
    level: 'OWNER' | 'MANAGERS',
    at: Date,
  ): Promise<void>;
  findMilestone(
    claimId: string,
    milestone: string,
  ): Promise<StoredSlaMilestone | undefined>;
  /** False when the row changed meanwhile (met or already paused). */
  pause(command: SlaPauseCommand): Promise<boolean>;
  resume(command: SlaResumeCommand): Promise<boolean>;
  /**
   * Changes claims.target_completion_at under the claim lock, moves an unpaused, unmet COMPLETION
   * milestone to the new due time and writes a TARGET_COMPLETION_CHANGED event. A replay of the
   * same request answers UPDATED again.
   */
  updateTargetCompletion(
    command: TargetCompletionCommand,
  ): Promise<TargetCompletionOutcome>;
}

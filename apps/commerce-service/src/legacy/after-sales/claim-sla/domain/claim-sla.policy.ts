import { addBusinessDays } from './business-calendar';

/** Pure SLA rules for claims (MF04 5.3). No Nest or Prisma imports. */
export const CLAIM_SLA_MILESTONES = [
  'TRIAGE',
  'DECISION',
  'INSPECTION',
  'QUOTE',
  'COMPLETION',
] as const;
export type ClaimSlaMilestone = (typeof CLAIM_SLA_MILESTONES)[number];

export function isClaimSlaMilestone(value: string): value is ClaimSlaMilestone {
  return CLAIM_SLA_MILESTONES.some((milestone) => milestone === value);
}

/** Business days allowed per milestone. COMPLETION has no fixed SLA: it follows target_completion_at. */
export const CLAIM_SLA_BUSINESS_DAYS: Readonly<
  Record<Exclude<ClaimSlaMilestone, 'COMPLETION'>, number>
> = { TRIAGE: 1, DECISION: 2, INSPECTION: 3, QUOTE: 2 };

export const CLAIM_SLA_TERMINAL_STATUSES = [
  'CLOSED',
  'REJECTED',
  'CANCELLED',
] as const;

export const SLA_PAUSE_REASON_MAX = 500;

export interface ClaimSlaEvent {
  readonly eventType: string;
  readonly fromStatus?: string;
  readonly toStatus?: string;
  readonly decisionCode?: string;
  readonly eventId: string;
  readonly occurredAt: Date;
  /** metadata_json.proposal === true: a decision that still awaits a second manager. */
  readonly isProposal: boolean;
}

export interface ClaimSlaFacts {
  readonly status: string;
  readonly submittedAt: Date | undefined;
  readonly targetCompletionAt: Date | undefined;
  /** Events in ascending order of occurredAt. */
  readonly events: readonly ClaimSlaEvent[];
  /** Commerce has a current (not draft) service quote for the current paid-maintenance decision. */
  readonly serviceQuoteIssued: boolean;
}

export interface DerivedMilestone {
  readonly milestone: ClaimSlaMilestone;
  readonly startedAt: Date;
  /** Due before paused time is added (COMPLETION: target_completion_at). */
  readonly baseDueAt: Date;
  readonly metAt: Date | undefined;
  /** QUOTE only: the decision event the quote must belong to. */
  readonly decisionEventId?: string;
}

const LEAVES_TRIAGE_FROM = ['SUBMITTED', 'TRIAGE_PENDING'];

function firstDecisionAfter(
  events: readonly ClaimSlaEvent[],
  after: Date,
): ClaimSlaEvent | undefined {
  return events.find(
    (event) =>
      event.eventType === 'MANAGER_DECISION' &&
      !event.isProposal &&
      event.occurredAt.getTime() >= after.getTime(),
  );
}

/**
 * Derives the milestones a claim has reached from its own data. Starts are facts; `metAt` is the
 * time of the next step. QUOTE `metAt` is left undefined here: the quote lives in Commerce, so the
 * scan fills it from `serviceQuoteIssued` (observation time).
 */
export function deriveMilestones(
  facts: ClaimSlaFacts,
  holidays: ReadonlySet<string>,
): DerivedMilestone[] {
  const result: DerivedMilestone[] = [];
  const due = (start: Date, days: number) =>
    addBusinessDays(start, days, holidays);
  const submittedAt = facts.submittedAt;
  if (submittedAt === undefined) return result;

  const leftTriage = facts.events.find(
    (event) =>
      event.eventType === 'STATUS_CHANGED' &&
      event.fromStatus !== undefined &&
      LEAVES_TRIAGE_FROM.includes(event.fromStatus),
  );
  result.push({
    milestone: 'TRIAGE',
    startedAt: submittedAt,
    baseDueAt: due(submittedAt, CLAIM_SLA_BUSINESS_DAYS.TRIAGE),
    metAt: leftTriage?.occurredAt,
  });

  if (leftTriage !== undefined) {
    const decision = firstDecisionAfter(facts.events, leftTriage.occurredAt);
    result.push({
      milestone: 'DECISION',
      startedAt: leftTriage.occurredAt,
      baseDueAt: due(leftTriage.occurredAt, CLAIM_SLA_BUSINESS_DAYS.DECISION),
      metAt: decision?.occurredAt,
    });
  }

  const received = facts.events.find(
    (event) =>
      event.eventType === 'STATUS_CHANGED' &&
      event.fromStatus === 'INSPECTION_REQUIRED' &&
      event.decisionCode === 'RING_RECEIVED',
  );
  if (received !== undefined) {
    const afterInspection = firstDecisionAfter(
      facts.events,
      received.occurredAt,
    );
    result.push({
      milestone: 'INSPECTION',
      startedAt: received.occurredAt,
      baseDueAt: due(received.occurredAt, CLAIM_SLA_BUSINESS_DAYS.INSPECTION),
      metAt: afterInspection?.occurredAt,
    });
  }

  const paidMaintenance = [...facts.events]
    .reverse()
    .find(
      (event) =>
        event.eventType === 'MANAGER_DECISION' &&
        !event.isProposal &&
        event.decisionCode === 'PAID_MAINTENANCE_APPROVED',
    );
  if (paidMaintenance !== undefined) {
    result.push({
      milestone: 'QUOTE',
      startedAt: paidMaintenance.occurredAt,
      baseDueAt: due(paidMaintenance.occurredAt, CLAIM_SLA_BUSINESS_DAYS.QUOTE),
      metAt: undefined,
      decisionEventId: paidMaintenance.eventId,
    });
  }

  if (facts.targetCompletionAt !== undefined) {
    result.push({
      milestone: 'COMPLETION',
      startedAt: submittedAt,
      baseDueAt: facts.targetCompletionAt,
      metAt: undefined,
    });
  }
  return result;
}

/** Statuses after which the claim work is done, so a COMPLETION milestone is met. */
export function isCompletionReached(status: string): boolean {
  return status === 'READY_FOR_RETURN' || status === 'CLOSED';
}

export function isTerminalStatus(status: string): boolean {
  return CLAIM_SLA_TERMINAL_STATUSES.some((value) => value === status);
}

export interface PausableMilestone {
  readonly startedAt: Date;
  readonly dueAt: Date;
  readonly metAt?: Date | undefined;
  readonly pausedAt?: Date | undefined;
  readonly pausedTotalMs: number;
  readonly overdueAt?: Date | undefined;
}

export type PauseCheck = 'OK' | 'MET' | 'ALREADY_PAUSED';

export function canPause(milestone: PausableMilestone): PauseCheck {
  if (milestone.metAt !== undefined) return 'MET';
  if (milestone.pausedAt !== undefined) return 'ALREADY_PAUSED';
  return 'OK';
}

export interface ResumeResult {
  readonly dueAt: Date;
  readonly pausedTotalMs: number;
  /** The overdue flag after resuming: kept only while the new due time has already passed. */
  readonly overdueAt: Date | undefined;
}

/** Resume adds the elapsed wall time to the due time. Business days are not recomputed. */
export function resumeMilestone(
  milestone: PausableMilestone,
  now: Date,
): ResumeResult {
  if (milestone.pausedAt === undefined) {
    throw new RangeError('Milestone is not paused');
  }
  const elapsed = Math.max(0, now.getTime() - milestone.pausedAt.getTime());
  const dueAt = new Date(milestone.dueAt.getTime() + elapsed);
  return {
    dueAt,
    pausedTotalMs: milestone.pausedTotalMs + elapsed,
    overdueAt:
      milestone.overdueAt !== undefined && now.getTime() > dueAt.getTime()
        ? milestone.overdueAt
        : undefined,
  };
}

export function isOverdue(
  milestone: Pick<PausableMilestone, 'dueAt' | 'metAt' | 'pausedAt'>,
  now: Date,
): boolean {
  return (
    milestone.metAt === undefined &&
    milestone.pausedAt === undefined &&
    now.getTime() > milestone.dueAt.getTime()
  );
}

export type EscalationLevel = 'OWNER' | 'MANAGERS';

export interface EscalationState {
  readonly dueAt: Date;
  readonly metAt?: Date | undefined;
  readonly pausedAt?: Date | undefined;
  readonly overdueAt?: Date | undefined;
  readonly ownerNotifiedAt?: Date | undefined;
  readonly managersNotifiedAt?: Date | undefined;
  readonly hasOwner: boolean;
}

/**
 * L2: the Claim Owner is told when the milestone first becomes overdue. All Managers are told when
 * it is still unmet one more business day after the due day, or at once when the claim has no
 * Owner. Each level at most once per milestone.
 */
export function escalationsDue(
  state: EscalationState,
  now: Date,
  holidays: ReadonlySet<string>,
): EscalationLevel[] {
  if (
    state.metAt !== undefined ||
    state.pausedAt !== undefined ||
    state.overdueAt === undefined ||
    now.getTime() <= state.dueAt.getTime()
  ) {
    return [];
  }
  const levels: EscalationLevel[] = [];
  if (state.hasOwner && state.ownerNotifiedAt === undefined) {
    levels.push('OWNER');
  }
  if (state.managersNotifiedAt === undefined) {
    const escalateAt = addBusinessDays(state.dueAt, 1, holidays);
    if (!state.hasOwner || now.getTime() > escalateAt.getTime()) {
      levels.push('MANAGERS');
    }
  }
  return levels;
}

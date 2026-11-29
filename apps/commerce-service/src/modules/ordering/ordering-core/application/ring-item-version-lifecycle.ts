/**
 * Ring Item Version statuses and transitions (D-P-20, decided 2026-11-26). Mirrored by the
 * `ordering_ring_item_versions_status_ck` CHECK constraint.
 *
 *   DRAFT -> READY_FOR_REVIEW          customer approval (PERSO-018)
 *   READY_FOR_REVIEW -> SUBMITTED      submit for review (PERSO-019)
 *   READY_FOR_REVIEW -> DRAFT          customer edits again
 *   SUBMITTED -> MANAGER_APPROVED | CHANGES_REQUESTED   Manager review (PERSO-022)
 *   CHANGES_REQUESTED -> DRAFT         customer edits again
 *   non-terminal -> CANCELLED          order cancelled
 *   SUPERSEDED                         only by CreateRingItemVersionFromCurrent (PERSO-025)
 */
export const RING_ITEM_VERSION_STATUSES = [
  'DRAFT',
  'READY_FOR_REVIEW',
  'SUBMITTED',
  'MANAGER_APPROVED',
  'CHANGES_REQUESTED',
  'SUPERSEDED',
  'CANCELLED',
] as const;
export type RingItemVersionStatus = (typeof RING_ITEM_VERSION_STATUSES)[number];

const TERMINAL: ReadonlySet<RingItemVersionStatus> = new Set([
  'SUPERSEDED',
  'CANCELLED',
]);

const TRANSITIONS: Readonly<
  Record<RingItemVersionStatus, readonly RingItemVersionStatus[]>
> = {
  DRAFT: ['READY_FOR_REVIEW', 'CANCELLED'],
  READY_FOR_REVIEW: ['SUBMITTED', 'DRAFT', 'CANCELLED'],
  SUBMITTED: ['MANAGER_APPROVED', 'CHANGES_REQUESTED', 'CANCELLED'],
  MANAGER_APPROVED: ['CANCELLED'],
  CHANGES_REQUESTED: ['DRAFT', 'CANCELLED'],
  SUPERSEDED: [],
  CANCELLED: [],
};

/** Statuses a change request may start from (a DRAFT is simply edited). */
const CHANGE_BASE: ReadonlySet<RingItemVersionStatus> = new Set([
  'READY_FOR_REVIEW',
  'SUBMITTED',
  'MANAGER_APPROVED',
  'CHANGES_REQUESTED',
]);

export function isRingItemVersionStatus(
  value: string,
): value is RingItemVersionStatus {
  return (RING_ITEM_VERSION_STATUSES as readonly string[]).includes(value);
}

export function isTerminal(status: RingItemVersionStatus): boolean {
  return TERMINAL.has(status);
}

export function canTransition(
  from: RingItemVersionStatus,
  to: RingItemVersionStatus,
): boolean {
  return TRANSITIONS[from].includes(to);
}

export function canStartChange(status: RingItemVersionStatus): boolean {
  return CHANGE_BASE.has(status);
}

export type TransitionDecision =
  | { kind: 'APPLY' }
  | { kind: 'ALREADY' }
  | { kind: 'REJECT'; reason: 'INVALID_TRANSITION' | 'STATUS_MISMATCH' };

/**
 * Decides a transition request. An identical repeat (already in `to`) is idempotent.
 * `expectedFrom` lets the caller fail fast when the version moved since it was read.
 */
export function decideTransition(input: {
  current: RingItemVersionStatus;
  to: RingItemVersionStatus;
  expectedFrom?: RingItemVersionStatus;
}): TransitionDecision {
  if (input.current === input.to) {
    return { kind: 'ALREADY' };
  }
  if (
    input.expectedFrom !== undefined &&
    input.expectedFrom !== input.current
  ) {
    return { kind: 'REJECT', reason: 'STATUS_MISMATCH' };
  }
  if (input.to === 'SUPERSEDED' || !canTransition(input.current, input.to)) {
    return { kind: 'REJECT', reason: 'INVALID_TRANSITION' };
  }
  return { kind: 'APPLY' };
}

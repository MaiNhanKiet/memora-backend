import {
  CLAIM_REASONS,
  CLAIM_TRIAGE_ACTIONS,
  type ClaimantAction,
  type ClaimStaffAction,
  type ClaimState,
} from '@app/contracts';
import { Refusal } from '../../../shared/refusal';
import {
  isEscalated,
  isOver,
  type StoredClaim,
  type StoredLine,
} from './stored-claim';

export type ClaimStep =
  | 'ASK_INFO'
  | 'SEND_INFO'
  | 'ASK_RING'
  | 'REJECT'
  | 'TAKE_RING'
  | 'PROPOSE'
  | 'ANSWER'
  | 'CONFIRM_PLAN'
  | 'ESCALATE'
  | 'HAND_BACK'
  | 'CANCEL';

interface Rule {
  readonly from: readonly ClaimState[];
  /** What else has to be true. */
  readonly when?: (claim: StoredClaim) => boolean;
}

const isWithoutRing = ({ received }: StoredClaim) => received === undefined;

/** Section 3.4 of docs/plans/active/after-sales-v3.md. */
const RULES: Readonly<Record<ClaimStep, Rule>> = {
  ASK_INFO: {
    from: ['SUBMITTED', 'UNDER_REVIEW'],
    // The customer agreed and the work order is made next.
    when: (claim) => !isReadyToStart(claim),
  },
  SEND_INFO: { from: ['NEEDS_INFO'] },
  ASK_RING: { from: ['SUBMITTED', 'NEEDS_INFO'], when: isWithoutRing },
  REJECT: {
    from: ['SUBMITTED', 'NEEDS_INFO', 'WAITING_PRODUCT'],
    when: isWithoutRing,
  },
  TAKE_RING: {
    from: [
      'SUBMITTED',
      'NEEDS_INFO',
      'WAITING_PRODUCT',
      'WAITING_CONFIRMATION',
    ],
    when: isWithoutRing,
  },
  PROPOSE: {
    from: [
      'SUBMITTED',
      'NEEDS_INFO',
      'WAITING_PRODUCT',
      'UNDER_REVIEW',
      'WAITING_CONFIRMATION',
    ],
  },
  ANSWER: { from: ['WAITING_CONFIRMATION'] },
  CONFIRM_PLAN: {
    from: ['UNDER_REVIEW'],
    when: (claim) => claim.acceptedAt !== undefined && !isReadyToStart(claim),
  },
  ESCALATE: {
    from: [
      'SUBMITTED',
      'NEEDS_INFO',
      'WAITING_PRODUCT',
      'UNDER_REVIEW',
      'WAITING_CONFIRMATION',
      'IN_PROCESS',
      'REFUND_PENDING',
      'READY_FOR_HANDOVER',
    ],
    when: (claim) => !isEscalated(claim),
  },
  HAND_BACK: {
    from: ['READY_FOR_HANDOVER'],
    when: (claim) => isQuickService(claim) && !claim.workOrderId,
  },
  CANCEL: {
    from: [
      'SUBMITTED',
      'NEEDS_INFO',
      'WAITING_PRODUCT',
      'WAITING_CONFIRMATION',
    ],
    when: isWithoutRing,
  },
};

export function canDo(step: ClaimStep, claim: StoredClaim): boolean {
  const { from, when } = RULES[step];
  return from.includes(claim.status) && (when?.(claim) ?? true);
}

export function requireStep(step: ClaimStep, claim: StoredClaim): void {
  if (!canDo(step, claim)) throw new Refusal(CLAIM_REASONS.STATE_CHANGED);
}

export function claimantActions({
  status,
  isRingInStore,
}: {
  readonly status: ClaimState;
  readonly isRingInStore: boolean;
}): ClaimantAction[] {
  const isAt = (step: ClaimStep) => RULES[step].from.includes(status);
  const actions: (ClaimantAction | false)[] = [
    isAt('SEND_INFO') && 'SEND_INFO',
    status === 'WAITING_PRODUCT' && 'BRING_RING',
    isAt('ANSWER') && 'ANSWER_PROPOSAL',
    isAt('CANCEL') && !isRingInStore && 'CANCEL',
  ];
  return actions.filter((action) => action !== false);
}

export function staffActions(claim: StoredClaim): ClaimStaffAction[] {
  const steps: readonly (readonly [ClaimStaffAction, ClaimStep])[] = [
    ...CLAIM_TRIAGE_ACTIONS.map((action) => [action, action] as const),
    ['TAKE_RING', 'TAKE_RING'],
    ['PROPOSE', 'PROPOSE'],
    ['RECORD_ANSWER', 'ANSWER'],
    ['CONFIRM_PLAN', 'CONFIRM_PLAN'],
    ['ESCALATE', 'ESCALATE'],
    ['HAND_BACK', 'HAND_BACK'],
  ];
  return steps.flatMap(([action, step]) => (canDo(step, claim) ? action : []));
}

/**
 * Agreed, with the ring here, and nothing left to look at: the work order can be made. Only then has a claim
 * under review no due time.
 */
export function isReadyToStart({
  status,
  acceptedAt,
  dueAt,
}: Pick<StoredClaim, 'status' | 'acceptedAt' | 'dueAt'>): boolean {
  return status === 'UNDER_REVIEW' && acceptedAt !== undefined && !dueAt;
}

/** Free services without any material: done while the customer waits, without a work order (AFT-11). */
export function isQuickService({
  resolution,
  lines,
}: {
  readonly resolution?: string;
  readonly lines: readonly Pick<
    StoredLine,
    'coverage' | 'metalGrams' | 'stones'
  >[];
}): boolean {
  return (
    resolution === 'REPAIR' &&
    lines.length > 0 &&
    lines.every(
      ({ coverage, metalGrams, stones }) =>
        coverage === 'FREE_MAINTENANCE' &&
        metalGrams === undefined &&
        stones.length === 0,
    )
  );
}

export function isOverdue(
  claim: Pick<StoredClaim, 'status' | 'dueAt'>,
  now: Date,
): boolean {
  return !isOver(claim) && claim.dueAt !== undefined && claim.dueAt < now;
}

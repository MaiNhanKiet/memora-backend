import {
  CLAIM_REASONS,
  CLAIM_TRIAGE_ACTIONS,
  type ClaimantAction,
  type ClaimStaffAction,
  type ClaimStartBlock,
  type ClaimState,
} from '@app/contracts';
import { Refusal } from '../../../shared/refusal';
import {
  CLAIM_ACTION,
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
  | 'STOP_REPAIR'
  | 'SHOW_FEE_QR'
  | 'HAND_BACK'
  | 'CANCEL';

interface Rule {
  readonly from: readonly ClaimState[];
  /** What else has to be true. */
  readonly when?: (claim: StoredClaim) => boolean;
}

const isWithoutRing = ({ received }: StoredClaim) => received === undefined;

/** Sections 3.4 and 4 of docs/plans/active/after-sales-v3.md. */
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
  STOP_REPAIR: {
    from: ['IN_PROCESS'],
    // During the check it is decided first whether the work is good.
    when: ({ resolution, work }) =>
      resolution === 'REPAIR' &&
      (work?.status === 'ASSIGNED' || work?.status === 'IN_PROGRESS'),
  },
  SHOW_FEE_QR: {
    from: ['READY_FOR_HANDOVER'],
    when: (claim) => isFeeOpen(handoverOf(claim)),
  },
  HAND_BACK: {
    from: ['READY_FOR_HANDOVER'],
    when: (claim) => !isFeeOpen(handoverOf(claim)),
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

/** What decides how the ring goes back to its owner. A claim and a row of a list both have it. */
export interface Handover {
  readonly status: ClaimState;
  readonly resolution?: string;
  readonly amountVnd: bigint;
  readonly isFeePaid: boolean;
  readonly hasWorkOrder: boolean;
}

export function handoverOf(claim: StoredClaim): Handover {
  return {
    status: claim.status,
    resolution: claim.resolution,
    amountVnd: claim.amountVnd,
    isFeePaid: claim.payment?.paidAt !== undefined,
    hasWorkOrder: claim.work !== undefined,
  };
}

/** The ring is ready and its fee is not paid yet (AFT-06). */
export function isFeeOpen({ status, amountVnd, isFeePaid }: Handover): boolean {
  return status === 'READY_FOR_HANDOVER' && amountVnd > 0n && !isFeePaid;
}

/** The one ready repair without a work order is a quick service: the customer never left the counter. */
export function needsPickupCode({
  resolution,
  hasWorkOrder,
}: Handover): boolean {
  return resolution !== 'REPAIR' || hasWorkOrder;
}

export function hasPickupCode(handover: Handover): boolean {
  return (
    handover.status === 'READY_FOR_HANDOVER' &&
    needsPickupCode(handover) &&
    !isFeeOpen(handover)
  );
}

export function claimantActions({
  isRingInStore,
  ...handover
}: Handover & { readonly isRingInStore: boolean }): ClaimantAction[] {
  const { status } = handover;
  const isAt = (step: ClaimStep) => RULES[step].from.includes(status);
  const actions: (ClaimantAction | false)[] = [
    isAt('SEND_INFO') && 'SEND_INFO',
    status === 'WAITING_PRODUCT' && 'BRING_RING',
    isAt('ANSWER') && 'ANSWER_PROPOSAL',
    isAt('CANCEL') && !isRingInStore && 'CANCEL',
    isFeeOpen(handover) && 'PAY_FEE',
    hasPickupCode(handover) && 'SHOW_PICKUP_CODE',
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
    ['STOP_REPAIR', 'STOP_REPAIR'],
    ['SHOW_FEE_QR', 'SHOW_FEE_QR'],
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

/** The one it waited for last. It is written down when it changes. */
export function startBlockOf(claim: StoredClaim): ClaimStartBlock | undefined {
  if (!isReadyToStart(claim)) return undefined;
  return waitsOf(claim).at(-1);
}

/** Every reason since the plan was agreed to, the oldest first. */
export function waitsOf({
  history,
}: Pick<StoredClaim, 'history'>): ClaimStartBlock[] {
  const agreed = history.findLastIndex(
    ({ action }) =>
      action === CLAIM_ACTION.AGREED || action === CLAIM_ACTION.PLAN_CONFIRMED,
  );
  return history
    .slice(agreed + 1)
    .filter(({ action }) => action === CLAIM_ACTION.WORK_WAITS)
    .map(({ changes }) => changes.reason as ClaimStartBlock);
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

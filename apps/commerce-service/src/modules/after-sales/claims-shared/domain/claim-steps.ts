import {
  CLAIM_REASONS,
  CLAIM_TRIAGE_ACTIONS,
  type ClaimantAction,
  type ClaimResolution,
  type ClaimStaffAction,
  type ClaimStartBlock,
  type ClaimState,
} from '@app/contracts';
import { Refusal } from '../../../shared/refusal';
import { isCovered } from './repair-offers';
import {
  CLAIM_ACTION,
  isEscalated,
  isOver,
  isOwnClaim,
  isWrittenOff,
  lastOf,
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
      // Only when the store lost the ring that waits for its owner, or broke it.
      'READY_FOR_HANDOVER',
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
      (resolution === 'REPAIR' || resolution === 'EXCHANGE') &&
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

/**
 * What one person can do. Money back is for the buyer (AFT-15): they agree to it, and somebody else who
 * brought the ring does not. Everything else is for the one who sent the claim.
 */
export function actionsOf(
  viewer: { readonly isRequester: boolean; readonly isOwner: boolean },
  claim: Parameters<typeof claimantActions>[0],
): ClaimantAction[] {
  const isOfOwner = (action: ClaimantAction) =>
    action === 'ANSWER_PROPOSAL' && claim.resolution === 'REFUND';
  return claimantActions(claim).filter((action) =>
    isOfOwner(action) ? viewer.isOwner : viewer.isRequester,
  );
}

/** Who answers the proposal: 403 when only the buyer can, 409 when another one waits for an answer now. */
export function requireAnswerer(claim: StoredClaim, userId: string): void {
  const { resolution, requester, ring } = claim;
  if (resolution === 'REFUND') {
    if (userId !== ring.owner.userId) {
      throw new Refusal(CLAIM_REASONS.OWNER_DECIDES);
    }
  } else if (userId !== requester.userId) {
    throw new Refusal(CLAIM_REASONS.STATE_CHANGED);
  }
}

/** The buyer sees a claim of somebody else for its money only. */
export function requireRequester(
  { requester }: Pick<StoredClaim, 'requester'>,
  userId: string,
): void {
  if (requester.userId !== userId) throw new Refusal(CLAIM_REASONS.NOT_FOUND);
}

/** Why the staff cannot propose it now, apart from who may and what it costs. */
export function proposalRefusal(
  claim: StoredClaim,
  resolution: ClaimResolution,
  isAgreed: boolean,
): string | undefined {
  const isGivenBack = resolution === 'RETURN_AS_IS';
  if (isReady(claim) && (isGivenBack || resolution === 'REPAIR')) {
    return CLAIM_REASONS.STATE_CHANGED;
  }
  if (isWrittenOff(claim) && (isGivenBack || resolution === 'REPAIR')) {
    return CLAIM_REASONS.RING_WRITTEN_OFF;
  }
  if ((isGivenBack || isAgreed) && !claim.received) {
    return CLAIM_REASONS.RING_NOT_IN_STORE;
  }
  return isAgreed && resolution === 'REFUND' && !isOwnClaim(claim)
    ? CLAIM_REASONS.OWNER_DECIDES
    : undefined;
}

/** What was agreed is done. Another plan is only for a ring that the store does not have any more. */
export function isReady({ status }: Pick<StoredClaim, 'status'>): boolean {
  return status === 'READY_FOR_HANDOVER';
}

/** `storeFault` needs the ring in the store, and a ring that is ready needs `storeFault`. */
export function requireStoreFault(
  claim: StoredClaim,
  isStoreFault: boolean,
): void {
  if (isStoreFault && !claim.received) {
    throw new Refusal(CLAIM_REASONS.RING_NOT_IN_STORE);
  }
  if (!isStoreFault && isReady(claim)) {
    throw new Refusal(CLAIM_REASONS.STATE_CHANGED);
  }
}

/**
 * Making a ring again is free, so a warranty has to cover it. A ring that broke while the store
 * repaired it is always made again. `ONLY_STORE_FAULT`: any other ring the store has, when a Manager writes down
 * that the store lost it or broke it.
 */
export function exchangeOf(
  claim: StoredClaim,
  offers: Parameters<typeof isCovered>[0],
): 'FREELY' | 'ONLY_STORE_FAULT' | undefined {
  if (
    !isReady(claim) &&
    (isCovered(offers, claim.createdAt) ||
      lastOf(claim, CLAIM_ACTION.WORK_STOPPED))
  ) {
    return 'FREELY';
  }
  return claim.received && 'ONLY_STORE_FAULT';
}

export function requireExchange(
  claim: StoredClaim,
  offers: Parameters<typeof isCovered>[0],
  isStoreFault: boolean,
): void {
  if (!isStoreFault && exchangeOf(claim, offers) !== 'FREELY') {
    throw new Refusal(CLAIM_REASONS.EXCHANGE_NOT_POSSIBLE);
  }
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

/** An agreed exchange whose work order is not made yet. Parts can be held for it. */
export function isExchangeWaiting(claim: StoredClaim): boolean {
  return claim.resolution === 'EXCHANGE' && isReadyToStart(claim);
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

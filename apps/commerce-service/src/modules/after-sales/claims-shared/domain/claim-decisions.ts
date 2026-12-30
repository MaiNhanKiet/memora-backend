import {
  CLAIM_CURRENT_AMOUNT,
  CLAIM_REASONS,
  type ClaimTriageAction,
} from '@app/contracts';
import { dueAfter } from '../../../shared/claims/working-days';
import { Refusal } from '../../../shared/refusal';
import {
  amountOf,
  amountOfProposal,
  type ClaimChange,
  type NewProposal,
} from './claim-change';
import {
  handoverOf,
  isExchangeWaiting,
  isFeeOpen,
  isQuickService,
  isReady,
  needsPickupCode,
  proposalRefusal,
  requireStep,
} from './claim-steps';
import { atCurrentPrice } from './price-proposal';
import { toProposalJson } from './proposal-json';
import {
  CLAIM_ACTION,
  type StoredClaim,
  type StoredLine,
} from './stored-claim';

/** `claim_sla_days` and `store_holidays` of the settings. */
export interface ClaimDays {
  readonly decision: number;
  readonly inspection: number;
  readonly holidays: readonly string[];
}

/**
 * The steps of a claim (section 3.4 of the plan). Each one looks at the claim as it is under its lock, and
 * refuses a step that came too late.
 */
export function triage(
  claim: StoredClaim,
  action: ClaimTriageAction,
  note: string,
): ClaimChange {
  requireStep(action, claim);
  switch (action) {
    case 'ASK_INFO':
      return {
        status: 'NEEDS_INFO',
        events: [{ action: CLAIM_ACTION.INFO_ASKED, facts: { note } }],
        dueAt: null,
      };
    case 'ASK_RING':
      return {
        status: 'WAITING_PRODUCT',
        events: [{ action: CLAIM_ACTION.RING_ASKED, facts: { note } }],
        dueAt: null,
      };
    case 'REJECT':
      return {
        status: 'REJECTED',
        events: [{ action: CLAIM_ACTION.REJECTED, facts: { note } }],
        dueAt: null,
        acceptedAt: null,
        rejectNote: note,
      };
  }
}

export function sendInfo(
  claim: StoredClaim,
  {
    text,
    pictureIds,
  }: { readonly text?: string; readonly pictureIds: readonly string[] },
  days: ClaimDays,
  now: Date,
): ClaimChange {
  requireStep('SEND_INFO', claim);
  return {
    ...backToStore(claim, days, now),
    events: [
      {
        action: CLAIM_ACTION.INFO_SENT,
        facts: { ...(text && { text }), pictures: pictureIds.length },
      },
    ],
    newPictureIds: pictureIds,
  };
}

/** What was agreed before stays agreed, but starts only after `confirmPlan` (AFT-04). */
export function takeRing(
  claim: StoredClaim,
  {
    condition,
    byUserId,
    pictureIds,
  }: {
    readonly condition: string;
    readonly byUserId: string;
    readonly pictureIds: readonly string[];
  },
  days: ClaimDays,
  now: Date,
): ClaimChange {
  requireStep('TAKE_RING', claim);
  return {
    status: 'UNDER_REVIEW',
    events: [
      {
        action: CLAIM_ACTION.RING_RECEIVED,
        facts: { condition, pictures: pictureIds.length },
      },
    ],
    dueAt: dueAfter(now, days.inspection, days.holidays),
    received: { condition, byUserId },
    newPictureIds: pictureIds,
  };
}

/**
 * Another proposal always asks the customer again (AFT-05). An exchange that waited for its parts does not
 * need them any more, unless it is agreed again at once.
 */
export function propose(
  claim: StoredClaim,
  proposal: NewProposal,
  isAgreed: boolean,
  now: Date,
): ClaimChange {
  requireStep('PROPOSE', claim);
  const refusal = proposalRefusal(claim, proposal.resolution, isAgreed);
  if (refusal) throw new Refusal(refusal);
  const isWaiting = isExchangeWaiting(claim);
  const undoesPlan = isReady(claim);
  const proposed = {
    action: CLAIM_ACTION.PROPOSED,
    facts: toProposalJson(proposal),
  };
  if (!isAgreed) {
    return {
      status: 'WAITING_CONFIRMATION',
      events: [proposed],
      dueAt: null,
      proposal,
      acceptedAt: null,
      freesParts: isWaiting,
      undoesPlan,
    };
  }
  return {
    ...startPlan(proposal),
    events: [
      proposed,
      {
        action: CLAIM_ACTION.AGREED,
        facts: {
          amount_vnd: Number(amountOfProposal(proposal)),
          at: 'STORE',
        },
      },
    ],
    proposal,
    acceptedAt: now,
    freesParts: isWaiting && proposal.resolution !== 'EXCHANGE',
    undoesPlan,
  };
}

export type ProposalAnswer = {
  readonly note?: string;
  /** Where the customer said it. */
  readonly at: 'ONLINE' | 'STORE';
} & (
  | { readonly accepted: true; readonly expectedAmountVnd: bigint }
  | { readonly accepted: false; readonly days: ClaimDays }
);

export function answerProposal(
  claim: StoredClaim,
  answer: ProposalAnswer,
  now: Date,
): ClaimChange {
  requireStep('ANSWER', claim);
  const { note, at } = answer;
  if (!answer.accepted) {
    return {
      ...backToStore(claim, answer.days, now),
      events: [
        { action: CLAIM_ACTION.DECLINED, facts: { ...(note && { note }), at } },
      ],
    };
  }
  const lines = claim.lines.map(atCurrentPrice);
  // Money back has no price that changes: a Manager wrote the amount.
  const amountVnd =
    claim.resolution === 'REFUND' ? claim.amountVnd : amountOf(lines);
  const unitPrices = changedPrices(claim.lines, lines);
  if (answer.expectedAmountVnd !== amountVnd) {
    const refusal = new Refusal(CLAIM_REASONS.PRICE_CHANGED, [
      { code: CLAIM_CURRENT_AMOUNT, message: String(amountVnd) },
    ]);
    if (unitPrices.size === 0) throw refusal;
    return {
      status: claim.status,
      events: [
        {
          action: CLAIM_ACTION.REPRICED,
          facts: { amount_vnd: [Number(claim.amountVnd), Number(amountVnd)] },
        },
      ],
      dueAt: null,
      unitPrices,
      refusal,
    };
  }
  return {
    ...(claim.received
      ? startPlan(claim)
      : { status: 'WAITING_PRODUCT', dueAt: null }),
    events: [
      {
        action: CLAIM_ACTION.AGREED,
        facts: { amount_vnd: Number(amountVnd), ...(note && { note }), at },
      },
    ],
    acceptedAt: now,
    unitPrices,
  };
}

export function confirmPlan(claim: StoredClaim): ClaimChange {
  requireStep('CONFIRM_PLAN', claim);
  return {
    ...startPlan(claim),
    events: [{ action: CLAIM_ACTION.PLAN_CONFIRMED }],
  };
}

export function escalate(claim: StoredClaim, reason: string): ClaimChange {
  requireStep('ESCALATE', claim);
  return {
    status: claim.status,
    events: [{ action: CLAIM_ACTION.ESCALATED, facts: { reason } }],
    dueAt: claim.dueAt ?? null,
  };
}

/** `isCodeTaken`: the code of this claim was shown, and is used up. */
export function handBack(
  claim: StoredClaim,
  note: string | undefined,
  isCodeTaken: boolean,
): ClaimChange {
  const handover = handoverOf(claim);
  if (isFeeOpen(handover)) throw new Refusal(CLAIM_REASONS.FEE_NOT_PAID);
  requireStep('HAND_BACK', claim);
  if (needsPickupCode(handover) && !isCodeTaken) {
    throw new Refusal(CLAIM_REASONS.PICKUP_CODE_REQUIRED);
  }
  return {
    status: 'CLOSED',
    events: [
      {
        action: CLAIM_ACTION.CLOSED,
        facts: {
          ...(note && { note }),
          ...(claim.newSerialNo && {
            serial_no: [claim.serialNo, claim.newSerialNo],
          }),
        },
      },
    ],
    dueAt: null,
    isRenumbered: claim.newSerialNo !== undefined,
  };
}

export function cancel(
  claim: StoredClaim,
  reason: string | undefined,
): ClaimChange {
  requireStep('CANCEL', claim);
  return {
    status: 'CANCELLED',
    events: [
      { action: CLAIM_ACTION.CANCELLED, ...(reason && { facts: { reason } }) },
    ],
    dueAt: null,
    acceptedAt: null,
  };
}

/** Agreed with the ring here: given back at once, or it waits for its work order or its money. */
function startPlan(
  plan: Parameters<typeof isQuickService>[0],
): Pick<ClaimChange, 'status' | 'dueAt' | 'starts'> {
  if (plan.resolution === 'REFUND') {
    return { status: 'REFUND_PENDING', dueAt: null, starts: 'REFUND' };
  }
  if (plan.resolution === 'EXCHANGE') {
    return { status: 'UNDER_REVIEW', dueAt: null, starts: 'EXCHANGE' };
  }
  const isReady = plan.resolution === 'RETURN_AS_IS' || isQuickService(plan);
  return {
    status: isReady ? 'READY_FOR_HANDOVER' : 'UNDER_REVIEW',
    dueAt: null,
  };
}

/** It is the turn of the store again. */
function backToStore(
  { received }: StoredClaim,
  days: ClaimDays,
  now: Date,
): Pick<ClaimChange, 'status' | 'dueAt'> {
  return received
    ? {
        status: 'UNDER_REVIEW',
        dueAt: dueAfter(now, days.inspection, days.holidays),
      }
    : {
        status: 'SUBMITTED',
        dueAt: dueAfter(now, days.decision, days.holidays),
      };
}

function changedPrices(
  before: readonly StoredLine[],
  after: readonly StoredLine[],
): Map<string, bigint> {
  return new Map(
    after
      .filter(
        ({ unitPriceVnd }, index) =>
          unitPriceVnd !== before[index].unitPriceVnd,
      )
      .map(({ id, unitPriceVnd }) => [id, unitPriceVnd]),
  );
}

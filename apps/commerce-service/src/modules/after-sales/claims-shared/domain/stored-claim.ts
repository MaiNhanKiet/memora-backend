import type {
  ClaimCoverage,
  ClaimResolution,
  ClaimState,
  ClaimWish,
  OrderPaymentStatus,
  WorkOrderState,
} from '@app/contracts';
import { CLAIM_ACTION } from '../../../shared/claims/claim-log';
import type { OrderedDesign } from '../../../shared/orders/design-snapshot';
import type { PaidFeeFacts } from '../../../shared/refunds/repair-fees';
import type { PlanDetails } from './claim-change';

export {
  CLAIM_ACTION,
  type ClaimAction,
} from '../../../shared/claims/claim-log';

export interface Person {
  readonly userId: string;
  readonly fullName: string;
  readonly phone?: string;
  readonly email?: string;
  readonly hasAccount: boolean;
}

export interface UsedStone {
  readonly componentId: string;
  readonly quantity: number;
}

/** A service of a proposal. Metal and stones have no column: they come from the audit log. */
export interface StoredLine {
  readonly id: string;
  readonly serviceId: string;
  readonly serviceName: string;
  readonly coverage: ClaimCoverage;
  readonly quantity: number;
  readonly unitPriceVnd: bigint;
  readonly materialFeeVnd: bigint;
  readonly note?: string;
  readonly durationDays: number;
  /** In the price list now. Absent: it has no price any more. */
  readonly currentPriceVnd?: bigint;
  readonly metalGrams?: string;
  readonly stones: readonly UsedStone[];
}

/** One row of the audit log of the claim, the oldest first in a claim. */
export interface ClaimHistoryEntry {
  readonly id: string;
  readonly action: string;
  readonly at: Date;
  readonly actor?: { readonly userId: string; readonly fullName: string };
  readonly changes: Readonly<Record<string, unknown>>;
}

export interface StoredClaim extends PlanDetails {
  readonly id: string;
  readonly code: string;
  readonly status: ClaimState;
  readonly requestedType: ClaimWish;
  readonly description: string;
  /** When the claim was sent; the ring can have another one now. */
  readonly serialNo: string;
  /** Of the ring that was made again. The ring itself gets it when it is handed back. */
  readonly newSerialNo?: string;
  readonly requester: Person;
  readonly relation?: string;
  readonly pictureIds: readonly string[];
  readonly received?: {
    readonly at: Date;
    readonly condition: string;
    readonly by: string;
  };
  readonly resolution?: ClaimResolution;
  readonly note?: string;
  readonly amountVnd: bigint;
  readonly lines: readonly StoredLine[];
  readonly acceptedAt?: Date;
  readonly dueAt?: Date;
  /** Of the last repair, also when it is over. */
  readonly work?: ClaimWork;
  /** Its fee when that was asked for, or the last refund of a REFUND. */
  readonly payment?: {
    readonly id: string;
    readonly amountVnd: bigint;
    readonly status: OrderPaymentStatus;
    readonly paidAt?: Date;
  };
  readonly closedAt?: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly ring: StoredRing;
  readonly history: readonly ClaimHistoryEntry[];
}

export interface ClaimWork {
  readonly id: string;
  readonly code: string;
  readonly status: WorkOrderState;
  readonly jewelerName: string;
  /** `YYYY-MM-DD`. */
  readonly dueDate?: string;
}

export interface StoredRing {
  readonly id: string;
  readonly serialNo?: string;
  readonly design: OrderedDesign;
  readonly warrantyExpiresAt?: Date;
  readonly orderId: string;
  readonly orderCode: string;
  readonly orderStatus: string;
  readonly completedAt?: Date;
  readonly owner: Person;
}

const OVER: readonly ClaimState[] = ['CLOSED', 'REJECTED', 'CANCELLED'];

export function isOver({ status }: Pick<StoredClaim, 'status'>): boolean {
  return OVER.includes(status);
}

export function lastOf(
  { history }: Pick<StoredClaim, 'history'>,
  ...actions: readonly string[]
): ClaimHistoryEntry | undefined {
  return history.findLast(({ action }) => actions.includes(action));
}

/** An exchange was agreed: the old ring is scrap and never goes back to anybody. */
export function isWrittenOff(claim: Pick<StoredClaim, 'history'>): boolean {
  return lastOf(claim, CLAIM_ACTION.RING_WRITTEN_OFF) !== undefined;
}

/** The old one, or the one that was made again and that the store lost before it was handed over. */
export function hasRingToWriteOff(
  claim: Pick<StoredClaim, 'history'>,
): boolean {
  const last = lastOf(
    claim,
    CLAIM_ACTION.RING_WRITTEN_OFF,
    CLAIM_ACTION.WORK_PASSED,
  );
  return last?.action !== CLAIM_ACTION.RING_WRITTEN_OFF;
}

/** What was paid for the repair, without what came by mistake. */
export function paidFeeOf(claim: Pick<StoredClaim, 'history'>): bigint {
  const { fee_vnd } = (lastOf(claim, CLAIM_ACTION.FEE_PAID)?.changes ??
    {}) as Partial<PaidFeeFacts>;
  return BigInt(fee_vnd ?? 0);
}

export function isOwnClaim({
  requester,
  ring,
}: Pick<StoredClaim, 'requester' | 'ring'>): boolean {
  return requester.userId === ring.owner.userId;
}

/** Money back is for the buyer: once it was proposed they see the claim, whoever sent it (AFT-15). */
export function isShownToOwner({
  history,
}: Pick<StoredClaim, 'history'>): boolean {
  return history.some(
    ({ action, changes }) =>
      action === CLAIM_ACTION.PROPOSED && changes.resolution === 'REFUND',
  );
}

export function isEscalated(claim: Pick<StoredClaim, 'history'>): boolean {
  return lastOf(claim, CLAIM_ACTION.ESCALATED) !== undefined;
}

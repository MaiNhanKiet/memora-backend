import type {
  ClaimCoverage,
  ClaimResolution,
  ClaimState,
  ClaimWish,
  WorkOrderState,
} from '@app/contracts';
import { CLAIM_ACTION } from '../../../shared/claims/claim-log';
import type { OrderedDesign } from '../../../shared/orders/design-snapshot';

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

export interface StoredClaim {
  readonly id: string;
  readonly code: string;
  readonly status: ClaimState;
  readonly requestedType: ClaimWish;
  readonly description: string;
  /** When the claim was sent; the ring can have another one now. */
  readonly serialNo: string;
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
  /** Its fee when that was asked for. */
  readonly payment?: { readonly id: string; readonly paidAt?: Date };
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

export function isEscalated(claim: Pick<StoredClaim, 'history'>): boolean {
  return lastOf(claim, CLAIM_ACTION.ESCALATED) !== undefined;
}

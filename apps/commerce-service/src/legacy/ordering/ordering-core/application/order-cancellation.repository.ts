import type {
  CancellationProductionSnapshot,
  OrderCancellationDetail,
  OrderCancellationSummary,
} from '@app/contracts';

export const ORDER_CANCELLATION_REPOSITORY = Symbol(
  'ORDER_CANCELLATION_REPOSITORY',
);
export const OPERATIONS_CANCELLATION_CONTROL = Symbol(
  'OPERATIONS_CANCELLATION_CONTROL',
);

export interface OperationsCancellationControl {
  /**
   * `allowPreLock` (C2): without an active Production Lock, Operations answers a snapshot with
   * `preLock: true` instead of a conflict.
   */
  snapshot(
    orderId: string,
    allowPreLock?: boolean,
  ): Promise<CancellationProductionSnapshot>;
  /**
   * `preLock` (C2): stop an order cancelled before the Production Lock (`finalConfirmationId` is
   * empty). The answer has `preLock: false` when a lock exists by then.
   */
  stop(
    orderId: string,
    requestId: string,
    finalConfirmationId: string,
    preLock?: boolean,
  ): Promise<CancellationProductionSnapshot>;
}

/** MF02-CANCEL01: only a request in PROCESSING can be resumed. */
export const CANCELLATION_NOT_RESUMABLE = 'CANCELLATION_NOT_RESUMABLE';

/** An approved decision that still has to stop production and finish. */
export interface PendingCancellation {
  finalConfirmationId: string;
  /** C2: the request was made before the Production Lock (FP/SW after P1). */
  preLock: boolean;
  input: CancellationDecision;
}

/** Why an approved decision went back to REQUESTED. */
export type ReleasedDecisionReason =
  'HANDOVER_ALREADY_RECORDED' | 'PRODUCTION_LOCKED';

export interface CancellationDecision {
  readonly orderId: string;
  readonly requestId: string;
  readonly managerId: string;
  readonly decision: 'APPROVE' | 'REJECT';
  readonly reason: string;
  readonly approvedCost?: number;
  readonly costEvidence?: string;
  /** Pricing rules: MEMORA's fault (approvedCost 0, no rule). */
  readonly memoraFault?: boolean;
  /** Pricing rules: the CANCELLATION_FEE the use case read for `stage` (APPROVE, not MEMORA fault). */
  readonly fee?: {
    readonly stage: string;
    readonly amount: number;
    readonly pricingRuleId: string;
  };
}

export interface OrderCancellationRepository {
  saveRequest(
    orderId: string,
    customerIdentityId: string,
    reason: string,
    snapshot: CancellationProductionSnapshot,
    unclaimedRequestId?: string,
    /** C3: source payment whose payer receives the refund. */
    refundDestinationPaymentId?: string,
  ): Promise<OrderCancellationSummary>;
  /**
   * Owner of the order and whether the Unclaimed Case request `requestId` already exists.
   * A request id that belongs to another kind of request is a conflict.
   */
  findUnclaimedContext(
    orderId: string,
    requestId: string,
  ): Promise<{ ownerCustomerIdentityId: string; requestExists: boolean }>;
  /**
   * Stores or resumes the decision. `input` in the result is the decision to continue with: the
   * stored one when the request was already approved (any Manager may resume it, G07). A `done`
   * result records the decision's customer notice in the outbox (same transaction).
   */
  /** Pricing rules: the stage of a REQUESTED request now; undefined once decided. */
  stageOf(orderId: string, requestId: string): Promise<string | undefined>;
  begin(
    input: CancellationDecision,
  ): Promise<{ done: OrderCancellationSummary } | PendingCancellation>;
  /**
   * MF02-CANCEL01: the stored decision of a PROCESSING request (its approver is kept); records
   * `managerId` and the time in the request history. Other statuses: CANCELLATION_NOT_RESUMABLE.
   */
  beginResume(
    orderId: string,
    requestId: string,
    managerId: string,
  ): Promise<PendingCancellation>;
  read(orderId: string, requestId: string): Promise<OrderCancellationDetail>;
  /** Keeps the last Operations or finish error on the PROCESSING request. */
  recordFailure(input: CancellationDecision, message: string): Promise<void>;
  /** Records the approved decision's customer notice in the outbox (same transaction). */
  finish(
    input: CancellationDecision,
    proof: CancellationProductionSnapshot,
  ): Promise<OrderCancellationSummary>;
  releaseDecision(
    input: CancellationDecision,
    reason: ReleasedDecisionReason,
  ): Promise<void>;
}

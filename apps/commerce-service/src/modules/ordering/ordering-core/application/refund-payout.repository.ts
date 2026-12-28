import type {
  PayoutUpdate,
  RefundPayoutStatus,
} from '../domain/refund-payout-status';
import type { RefundTarget } from './claim-finance.repository';

export const REFUND_PAYOUT_REPOSITORY = Symbol('REFUND_PAYOUT_REPOSITORY');

/** Payments a refund is paid back from: the order, or the service-fee ledger of a claim. */
export type RefundScope =
  | { readonly kind: 'ORDER'; readonly orderId: string }
  | { readonly kind: 'CLAIM_SERVICE_FEE'; readonly claimId: string };

/** A succeeded PayOS payment of the scope: a possible refund destination. */
export interface DestinationSourcePayment {
  readonly transactionId: string;
  readonly providerOrderCode: number;
  readonly amount: number;
  readonly currency: string;
  readonly paymentStage: string;
  readonly completedAt?: Date;
}

export interface ScopeLedger {
  /** Succeeded payments of the scope (every method). */
  readonly collected: number;
  /** Succeeded refunds of the scope, except the refund being paid out. */
  readonly refunded: number;
  /** Unresolved payouts of other refunds of the scope. */
  readonly inFlight: number;
}

export interface PayoutRefund {
  readonly id: string;
  readonly status: string;
  readonly amount: number;
  readonly currency: string;
  readonly target: RefundTarget;
  readonly scope: RefundScope;
  /** Store staff already recorded transfer evidence: the manual path is in progress. */
  readonly manualSettlementStarted: boolean;
  /** Destination chosen when the refund was requested (customer or Store staff). */
  readonly destination?: {
    readonly sourceTransactionId: string;
    readonly chosenBy: 'CUSTOMER' | 'STAFF';
    readonly confirmationNote?: string;
  };
}

export interface RefundPayoutRecord {
  readonly id: string;
  readonly refundTransactionId: string;
  readonly refundStatus: string;
  readonly sourceTransactionId: string;
  readonly referenceId: string;
  readonly idempotencyKey: string;
  readonly requestFingerprint: string;
  readonly providerPayoutId?: string;
  readonly amount: number;
  readonly currency: string;
  readonly estimatedFee?: number;
  readonly toBin: string;
  readonly accountLast4: string;
  readonly recipientName?: string;
  readonly lookupVerified: boolean;
  readonly status: RefundPayoutStatus;
  readonly approvalState?: string;
  readonly errorCode?: string;
  readonly bankReference?: string;
  readonly requestedByUserId: string;
  readonly checkAttempts: number;
  readonly nextCheckAt?: Date;
  readonly reconcileStoppedAt?: Date;
  readonly attentionReason?: string;
  readonly submittedAt?: Date;
  readonly completedAt?: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  /** The refund's order (cancellation refund) or claim (after-sales refund). */
  readonly orderId?: string;
  readonly claimId?: string;
}

export interface NewRefundPayout {
  readonly id: string;
  readonly refundTransactionId: string;
  readonly sourceTransactionId: string;
  readonly referenceId: string;
  readonly idempotencyKey: string;
  readonly requestFingerprint: string;
  readonly amount: number;
  readonly currency: string;
  readonly estimatedFee?: number;
  readonly toBin: string;
  readonly accountLast4: string;
  readonly recipientName?: string;
  readonly lookupVerified: boolean;
  readonly requestedByUserId: string;
  /** First reconcile check if the create call never returns (lost SUBMITTING row). */
  readonly nextCheckAt: Date;
}

export interface RefundPayoutRepository {
  orderExists(orderId: string): Promise<boolean>;
  /** Claim or order cancellation refund (the refunds `confirm-settlement` settles). */
  findRefund(refundTransactionId: string): Promise<PayoutRefund>;
  listSourcePayments(
    scope: RefundScope,
  ): Promise<readonly DestinationSourcePayment[]>;
  readLedger(
    scope: RefundScope,
    excludeRefundId?: string,
  ): Promise<ScopeLedger>;
  findPayout(id: string): Promise<RefundPayoutRecord | undefined>;
  findByIdempotencyKey(key: string): Promise<RefundPayoutRecord | undefined>;
  findLatestPayout(
    refundTransactionId: string,
  ): Promise<RefundPayoutRecord | undefined>;
  /** payout-wallet-and-reconcile: payouts with these statuses, oldest first. */
  listPayouts(
    statuses: readonly string[],
    skip: number,
    take: number,
  ): Promise<{ readonly items: RefundPayoutRecord[]; readonly total: number }>;
  countPayouts(statuses: readonly string[]): Promise<number>;
  /**
   * Under the refund lock: the refund is still PENDING without transfer evidence, it has no
   * payout in flight or succeeded, and the amount fits the scope; then stores SUBMITTING.
   * A repeated idempotency key returns the stored payout instead.
   */
  begin(
    payout: NewRefundPayout,
  ): Promise<
    | { readonly created: RefundPayoutRecord }
    | { readonly existing: RefundPayoutRecord }
  >;
  /**
   * Applies what PayOS reported. SUCCEEDED settles the refund like `confirm-settlement`; a failed
   * payout records the reason and leaves the refund PENDING for the manual path. A payout that is
   * already final is never reopened; a later different answer only sets an attention reason.
   * When the refund row is SUCCEEDED, REFUND_PAID is recorded in the outbox (same transaction).
   */
  apply(
    id: string,
    update: PayoutUpdate,
    options: {
      readonly now: Date;
      readonly nextCheckAt?: Date;
      readonly countCheck: boolean;
    },
  ): Promise<RefundPayoutRecord>;
  /** Leases due unresolved payouts (other instances skip them until `leaseUntil`). */
  claimDue(
    now: Date,
    limit: number,
    leaseUntil: Date,
  ): Promise<readonly RefundPayoutRecord[]>;
  /** No answer from PayOS this time: keep the status (a lost SUBMITTING becomes UNKNOWN). */
  reschedule(
    id: string,
    options: { readonly now: Date; readonly nextCheckAt: Date },
  ): Promise<void>;
  /** 7 days without a final answer: stop the worker and flag the payout for the Manager. */
  stopReconcile(id: string, now: Date): Promise<RefundPayoutRecord | undefined>;
}

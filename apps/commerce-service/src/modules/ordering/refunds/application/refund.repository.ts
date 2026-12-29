import type { PayoutOutcome } from '../domain/payout';
import type { PayoutRecord } from '../domain/payment-record';

export const REFUND_REPOSITORY = Symbol('REFUND_REPOSITORY');

interface NoticedClaim {
  readonly id: string;
  readonly code: string;
  readonly requesterId: string;
}

/** What the notices say about a refund. */
export interface NoticedRefund {
  readonly refundId: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
  /** Of a fee: the money goes to the requester, who can be somebody else than the buyer. */
  readonly claim?: NoticedClaim;
  readonly amountVnd: bigint;
}

export interface RefundChange {
  /** CONTRADICTED: it was closed before, and PayOS now says the opposite. The row stays as it is. */
  readonly kind: 'SUCCEEDED' | 'FAILED' | 'CONTRADICTED';
  readonly refund: NoticedRefund;
  /** The claim that waited for this money: it is over now. */
  readonly closedClaim?: NoticedClaim;
}

interface Refused {
  /** Code of ORDER_REASONS or REFUND_REASONS. Nothing was written. */
  readonly refused: string;
}

/** Every change is one transaction with its order locked. */
export interface RefundRepository {
  open(input: {
    readonly orderId: string;
    readonly amountVnd: bigint;
    readonly reason: string;
    readonly sourcePaymentId?: string;
    readonly actorUserId: string;
    readonly now: Date;
  }): Promise<{ readonly refundId: string } | Refused>;
  /**
   * Writes down that the refund is sent. False: it was sent, paid by hand or closed before, and
   * nobody else may send it.
   */
  begin(
    refundId: string,
    payout: PayoutRecord,
    actorUserId: string,
  ): Promise<boolean>;
  /** What PayOS said. Undefined: nothing to tell anybody. Can be repeated, in any order. */
  apply(
    refundId: string,
    outcome: PayoutOutcome,
    options: {
      readonly now: Date;
      /** Absent: PayOS or the sweep. */
      readonly actorUserId?: string;
    },
  ): Promise<RefundChange | undefined>;
  payByHand(input: {
    readonly refundId: string;
    readonly transactionCode: string;
    readonly evidenceAssetId: string;
    readonly actorUserId: string;
    readonly now: Date;
  }): Promise<RefundChange | Refused>;
}

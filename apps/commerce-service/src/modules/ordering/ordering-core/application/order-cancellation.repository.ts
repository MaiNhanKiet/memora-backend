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
  snapshot(orderId: string): Promise<CancellationProductionSnapshot>;
  stop(
    orderId: string,
    requestId: string,
    finalConfirmationId: string,
  ): Promise<CancellationProductionSnapshot>;
}

export interface CancellationDecision {
  readonly orderId: string;
  readonly requestId: string;
  readonly managerId: string;
  readonly decision: 'APPROVE' | 'REJECT';
  readonly reason: string;
  readonly approvedCost?: number;
  readonly costEvidence?: string;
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
   * stored one when the request was already approved (any Manager may resume it, G07).
   */
  begin(
    input: CancellationDecision,
  ): Promise<
    | { done: OrderCancellationSummary }
    | { finalConfirmationId: string; input: CancellationDecision }
  >;
  read(orderId: string, requestId: string): Promise<OrderCancellationDetail>;
  /** Keeps the last Operations or finish error on the PROCESSING request. */
  recordFailure(input: CancellationDecision, message: string): Promise<void>;
  finish(
    input: CancellationDecision,
    proof: CancellationProductionSnapshot,
  ): Promise<OrderCancellationSummary>;
  releaseDecision(input: CancellationDecision): Promise<void>;
}

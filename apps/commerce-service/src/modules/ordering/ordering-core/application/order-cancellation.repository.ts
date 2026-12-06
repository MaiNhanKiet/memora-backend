import type {
  CancellationProductionSnapshot,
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
  ): Promise<OrderCancellationSummary>;
  begin(
    input: CancellationDecision,
  ): Promise<
    { done: OrderCancellationSummary } | { finalConfirmationId: string }
  >;
  finish(
    input: CancellationDecision,
    proof: CancellationProductionSnapshot,
  ): Promise<OrderCancellationSummary>;
  releaseDecision(input: CancellationDecision): Promise<void>;
}

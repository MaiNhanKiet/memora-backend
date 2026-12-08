import type {
  ClaimExecutionContext,
  GetClaimFinanceStatusResponse,
  ListAdminPaymentsRequest,
  ListAdminPaymentsResponse,
  ManageClaimServiceQuoteRequest,
  RefundSettlementResponse,
  StoredRefundEvidence,
} from '@app/contracts';
import type { OrderingQuoteRecord } from './ordering.repository';

export const CLAIM_FINANCE_REPOSITORY = Symbol('CLAIM_FINANCE_REPOSITORY');

export interface ClaimQuoteCommand extends Omit<
  ManageClaimServiceQuoteRequest,
  'actor'
> {
  readonly userId: string;
  readonly context: ClaimExecutionContext;
}

export type RefundTarget = {
  readonly status: string;
} & (
  | { readonly kind: 'CLAIM'; readonly claimId: string; readonly stage: string }
  | { readonly kind: 'ORDER_CANCELLATION' }
);

export interface ClaimFinanceRepository {
  manageQuote(command: ClaimQuoteCommand): Promise<OrderingQuoteRecord>;
  declineQuote(
    claimId: string,
    quoteId: string,
    ownerId: string,
    reason?: string,
  ): Promise<OrderingQuoteRecord>;
  listPayments(
    request: Omit<ListAdminPaymentsRequest, 'actor'>,
  ): Promise<ListAdminPaymentsResponse>;
  status(claimId: string): Promise<GetClaimFinanceStatusResponse>;
  findRefundEvidence(
    transactionId: string,
  ): Promise<
    | { requestId: string; reference: string; key: string; contentType: string }
    | undefined
  >;
  findRefund(transactionId: string): Promise<RefundTarget>;
  recordEvidence(
    transactionId: string,
    requestId: string,
    staffId: string,
    reference: string,
    evidence: StoredRefundEvidence,
    expectedEvidenceRequestId?: string,
  ): Promise<RefundSettlementResponse>;
  confirm(
    transactionId: string,
    expectedId: string,
    managerId: string,
  ): Promise<RefundSettlementResponse>;
}

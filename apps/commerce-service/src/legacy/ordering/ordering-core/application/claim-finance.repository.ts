import type {
  ClaimExecutionContext,
  ClaimServiceQuotePreview,
  GetClaimFinanceStatusResponse,
  ListAdminPaymentsRequest,
  ListAdminPaymentsResponse,
  ManageClaimServiceQuoteRequest,
  RefundSettlementResponse,
  StoredRefundEvidence,
} from '@app/contracts';
import type { OrderingQuoteRecord } from './ordering.repository';
import type { PaymentSummaryRow } from './payment-summary';

export const CLAIM_FINANCE_REPOSITORY = Symbol('CLAIM_FINANCE_REPOSITORY');

export interface ClaimQuoteCommand extends Omit<
  ManageClaimServiceQuoteRequest,
  'actor'
> {
  readonly userId: string;
  readonly context: ClaimExecutionContext;
}

export interface ClaimQuotePreviewCommand {
  readonly claimId: string;
  readonly action: 'ISSUE' | 'REVISE';
  readonly expectedQuoteId?: string;
  readonly quantity?: number;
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
  previewQuote(
    command: ClaimQuotePreviewCommand,
  ): Promise<ClaimServiceQuotePreview>;
  declineQuote(
    claimId: string,
    quoteId: string,
    ownerId: string,
    reason?: string,
  ): Promise<OrderingQuoteRecord>;
  listPayments(
    request: Omit<ListAdminPaymentsRequest, 'actor'>,
  ): Promise<ListAdminPaymentsResponse>;
  /** receipts-summary: SUCCEEDED transactions settled in [startUtc, endUtc), per Vietnam day. */
  summarizePayments(
    startUtc: Date,
    endUtc: Date,
  ): Promise<readonly PaymentSummaryRow[]>;
  status(claimId: string): Promise<GetClaimFinanceStatusResponse>;
  findRefundEvidence(
    transactionId: string,
  ): Promise<
    | { requestId: string; reference: string; key: string; contentType: string }
    | undefined
  >;
  findRefund(transactionId: string): Promise<RefundTarget>;
  /** C3: status of a PayOS payout of this refund that is in flight or succeeded, if any. */
  findAutomaticPayout(transactionId: string): Promise<string | undefined>;
  recordEvidence(
    transactionId: string,
    requestId: string,
    staffId: string,
    reference: string,
    evidence: StoredRefundEvidence,
    expectedEvidenceRequestId?: string,
  ): Promise<RefundSettlementResponse>;
  /** A SUCCEEDED refund records REFUND_PAID in the outbox (same transaction). */
  confirm(
    transactionId: string,
    expectedId: string,
    managerId: string,
  ): Promise<RefundSettlementResponse>;
}

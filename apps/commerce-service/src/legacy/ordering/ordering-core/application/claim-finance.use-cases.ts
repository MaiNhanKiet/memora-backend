import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  isValidPagination,
  parseVerifiedActor,
  requireUserActor,
} from '@app/common';
import {
  ADMIN_PAYMENT_STAGES,
  ADMIN_PAYMENT_STATUSES,
  ADMIN_PAYMENT_TYPES,
  ClaimQuoteAction,
  type ConfirmRefundSettlementRequest,
  type DeclineClaimServiceQuoteRequest,
  type ListAdminPaymentsRequest,
  type ManageClaimServiceQuoteRequest,
  type PreviewClaimServiceQuoteRequest,
  type RecordRefundSettlementEvidenceRequest,
  type AdminPaymentSummary,
  type GetAdminPaymentSummaryRequest,
} from '@app/contracts';
import { paymentSummaryRange, summarizePayments } from './payment-summary';
import { Inject } from '@nestjs/common';
import { GrpcOperationsClaimAccess } from '../infrastructure/operations-claim-access.adapter';
import {
  CLAIM_FINANCE_REPOSITORY,
  type ClaimFinanceRepository,
  type RefundTarget,
} from './claim-finance.repository';
import { requireClaimQuoteAccess } from './operations-claim-access.port';
import { requireRefundAuthorization } from './refund-authorization';
import { mapQuoteToDetail } from './ordering.mapper';

function id(value: string) {
  if (!isUUID(value))
    throw new BadRequestException('Invalid resource identifier');
  return value.toLowerCase();
}
function note(value: string | undefined, max = 1000) {
  const result = value?.trim();
  if (value !== undefined && (!result || result.length > max))
    throw new BadRequestException('Invalid explanation');
  return result;
}

@Injectable()
export class ClaimFinanceUseCases {
  constructor(
    @Inject(CLAIM_FINANCE_REPOSITORY)
    private readonly repository: ClaimFinanceRepository,
    private readonly operations: GrpcOperationsClaimAccess,
  ) {}

  async manage(request: ManageClaimServiceQuoteRequest) {
    const userId = requireUserActor(parseVerifiedActor(request.actor)).userId;
    const claimId = id(request.claimId);
    const requestId = id(request.requestId);
    if (!['ISSUE', 'REVISE', 'VOID'].includes(request.action))
      throw new BadRequestException('Unknown service quote action');
    if (
      request.quantity !== undefined &&
      (!Number.isInteger(request.quantity) ||
        request.quantity < 1 ||
        request.quantity > 99)
    ) {
      throw new BadRequestException('Invalid service quantity');
    }
    const reason = note(request.reason);
    if (request.action === 'VOID' && !reason)
      throw new BadRequestException('A cancellation reason is required');
    const context = await this.approvedContext(
      claimId,
      request.decisionEventId,
    );
    if (request.action !== 'ISSUE' && context.workOrderInProgress)
      throw new ConflictException('WORK_ORDER_IN_PROGRESS');
    const quote = await this.repository.manageQuote({
      claimId,
      requestId,
      userId,
      context,
      action: request.action,
      reason,
      quantity: request.quantity,
      expectedQuoteId:
        request.expectedQuoteId === undefined
          ? undefined
          : id(request.expectedQuoteId),
      decisionEventId: context.decisionEventId,
      expectedPreviewToken: request.expectedPreviewToken,
    });
    return mapQuoteToDetail(quote);
  }

  /** Read-only price preview; same validation and pricing as ISSUE/REVISE. */
  async preview(request: PreviewClaimServiceQuoteRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    const claimId = id(request.claimId);
    if (request.action !== 'ISSUE' && request.action !== 'REVISE')
      throw new BadRequestException('Only ISSUE or REVISE can be previewed');
    if (
      request.quantity !== undefined &&
      (!Number.isInteger(request.quantity) ||
        request.quantity < 1 ||
        request.quantity > 99)
    ) {
      throw new BadRequestException('Invalid service quantity');
    }
    const context = await this.approvedContext(
      claimId,
      request.decisionEventId,
    );
    return this.repository.previewQuote({
      claimId,
      action: request.action,
      context,
      quantity: request.quantity,
      expectedQuoteId:
        request.expectedQuoteId === undefined
          ? undefined
          : id(request.expectedQuoteId),
    });
  }

  private async approvedContext(
    claimId: string,
    decisionEventId: string | undefined,
  ) {
    const context = await this.operations.getExecutionContext(claimId);
    if (
      context.claimId !== claimId ||
      context.status !== 'RESOLUTION_IN_PROGRESS' ||
      context.processingStatus !== 'WAITING_SERVICE_QUOTE' ||
      context.decisionCode !== 'PAID_MAINTENANCE_APPROVED' ||
      !context.decisionEventId ||
      context.decisionEventId !== decisionEventId
    ) {
      throw new ConflictException(
        'The current approved service decision is required',
      );
    }
    return context;
  }

  async decline(request: DeclineClaimServiceQuoteRequest) {
    const owner = await requireClaimQuoteAccess(
      this.operations,
      request.claimId,
      request.actor,
      ClaimQuoteAction.ACCEPT_QUOTE,
    );
    return mapQuoteToDetail(
      await this.repository.declineQuote(
        id(request.claimId),
        id(request.quoteId),
        owner,
        note(request.reason),
      ),
    );
  }

  /** receipts-summary: settled receipts and refunds of a Vietnam date range, bucketed. */
  async summary(
    request: GetAdminPaymentSummaryRequest,
  ): Promise<AdminPaymentSummary> {
    requireUserActor(parseVerifiedActor(request.actor));
    const range = paymentSummaryRange(
      request.from,
      request.to,
      request.groupBy,
    );
    const rows = await this.repository.summarizePayments(
      range.startUtc,
      range.endUtc,
    );
    return summarizePayments(rows, range);
  }

  async list({
    actor,
    orderId,
    claimId,
    page,
    limit,
    includeSettlementEvidence,
    status,
    stages,
    transactionType,
  }: ListAdminPaymentsRequest) {
    requireUserActor(parseVerifiedActor(actor));
    if (!isValidPagination(page, limit) || page > 2147483647)
      throw new BadRequestException('Invalid payment pagination');
    if (
      (status !== undefined && !ADMIN_PAYMENT_STATUSES.includes(status)) ||
      (transactionType !== undefined &&
        !ADMIN_PAYMENT_TYPES.includes(transactionType)) ||
      (stages !== undefined &&
        (stages.length > ADMIN_PAYMENT_STAGES.length ||
          stages.some((stage) => !ADMIN_PAYMENT_STAGES.includes(stage))))
    ) {
      throw new BadRequestException('Invalid payment filters');
    }
    const result = await this.repository.listPayments({
      page,
      limit,
      orderId: orderId === undefined ? undefined : id(orderId),
      claimId: claimId === undefined ? undefined : id(claimId),
      status,
      stages,
      transactionType,
    });
    if (!includeSettlementEvidence || (!orderId && !claimId)) return result;
    const items = await Promise.all(
      (result.items ?? []).map(async (item) => {
        if (item.transactionType !== 'REFUND') return item;
        const evidence = await this.repository.findRefundEvidence(
          item.transactionId,
        );
        if (!evidence) return item;
        const { url } = await this.operations.getRefundEvidenceDownload({
          refundTransactionId: item.transactionId,
          requestId: evidence.requestId,
          key: evidence.key,
          contentType: evidence.contentType,
        });
        return {
          ...item,
          settlementEvidenceRequestId: evidence.requestId,
          settlementEvidenceUrl: url,
          transferReference: evidence.reference,
        };
      }),
    );
    return { ...result, items };
  }

  status(claimId: string) {
    return this.repository.status(id(claimId));
  }

  async record(request: RecordRefundSettlementEvidenceRequest) {
    const userId = requireUserActor(parseVerifiedActor(request.actor)).userId;
    const transactionId = id(request.refundTransactionId);
    const requestId = id(request.requestId);
    const reference = note(request.transferReference, 150);
    if (
      !reference ||
      !request.evidenceBytes?.byteLength ||
      request.evidenceBytes.byteLength > 3_000_000
    ) {
      throw new BadRequestException(
        'Bank reference and evidence of at most 3 MB are required',
      );
    }
    const expectedEvidenceRequestId =
      request.expectedEvidenceRequestId === undefined ||
      request.expectedEvidenceRequestId === ''
        ? undefined
        : id(request.expectedEvidenceRequestId);
    const target = await this.repository.findRefund(transactionId);
    if (target.status !== 'SUCCEEDED')
      await this.requireAuthorization(target, transactionId);
    // C3: no manual transfer while a PayOS payout of this refund may still move money.
    const payout = await this.repository.findAutomaticPayout(transactionId);
    if (payout)
      throw new ConflictException(`REFUND_PAYOUT_IN_PROGRESS:${payout}`);
    // Fail before the file is stored when the client has not seen the current evidence.
    const existing = await this.repository.findRefundEvidence(transactionId);
    if (
      existing &&
      existing.requestId !== requestId &&
      existing.requestId !== expectedEvidenceRequestId
    ) {
      throw new ConflictException(`EVIDENCE_EXISTS:${existing.requestId}`);
    }
    const evidence = await this.operations.storeRefundEvidence({
      refundTransactionId: transactionId,
      requestId,
      evidence: {
        bytes: request.evidenceBytes,
        contentType: request.contentType,
      },
    });
    return this.repository.recordEvidence(
      transactionId,
      requestId,
      userId,
      reference,
      evidence,
      expectedEvidenceRequestId,
    );
  }

  async confirm(request: ConfirmRefundSettlementRequest) {
    const managerId = requireUserActor(
      parseVerifiedActor(request.actor),
    ).userId;
    const transactionId = id(request.refundTransactionId);
    const target = await this.repository.findRefund(transactionId);
    if (target.status !== 'SUCCEEDED')
      await this.requireAuthorization(target, transactionId);
    // A SUCCEEDED refund records REFUND_PAID in the outbox in the confirmation's transaction.
    return this.repository.confirm(
      transactionId,
      id(request.expectedEvidenceRequestId),
      managerId,
    );
  }

  private requireAuthorization(target: RefundTarget, transactionId: string) {
    return requireRefundAuthorization(this.operations, target, transactionId);
  }
}

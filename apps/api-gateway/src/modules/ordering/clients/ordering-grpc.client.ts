import type {
  ManageClaimServiceQuoteRequest,
  DeclineClaimServiceQuoteRequest,
  PreviewClaimServiceQuoteRequest,
  ListAdminPaymentsRequest,
  GetAdminPaymentSummaryRequest,
  RecordRefundSettlementEvidenceRequest,
  ConfirmRefundSettlementRequest,
  CreateRefundPayoutRequest,
  ListRefundDestinationsRequest,
  ListRefundDestinationsResponse,
  PreviewRefundPayoutRequest,
  RefreshRefundPayoutRequest,
  GetPayoutWalletBalanceRequest,
  ListRefundPayoutsRequest,
  RefundPayoutPreview,
  RefundPayoutView,
} from '@app/contracts';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import type {
  AcceptServiceQuoteRequest,
  AcceptServiceQuoteResponse,
  RequestOrderCancellationRequest,
  DecideOrderCancellationRequest,
  ResumeOrderCancellationRequest,
  GetOrderCancellationRequest,
  CommerceOrderingServiceClient,
  CreateClaimPaymentLinkRequest,
  CreateRefundRequestMessage,
  CreateRefundResponse,
  GetReturnRefundLimitRequest,
  GetOrderInvoiceRequest,
  GetPaymentReceiptRequest,
  ListAdminClaimQuotesRequest,
  ListAdminClaimQuotesResponse,
  ListClaimPaymentsRequest,
  ListClaimPaymentsResponse,
  ListClaimQuotesRequest,
  ListClaimQuotesResponse,
  OrderInvoiceDetail,
  PaymentLinkResponse,
  PaymentReceiptDetail,
  PaymentTransactionDetail,
  ReconcilePaymentTransactionRequest,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';

export const COMMERCE_ORDERING_GRPC_CLIENT = 'COMMERCE_ORDERING_GRPC_CLIENT';
/**
 * C3 refund destinations read PayOS payment information (and may load the VietQR bank
 * directory); a payout also reads the balance, the fee and sends the payout. Longer than the
 * default 5 s.
 */
const REFUND_DESTINATION_RPC_TIMEOUT_MS = 20_000;
const REFUND_PAYOUT_RPC_TIMEOUT_MS = 45_000;

@Injectable()
export class OrderingGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private orderingService!: CommerceOrderingServiceClient;

  constructor(
    @Inject(COMMERCE_ORDERING_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.orderingService =
      this.grpcClient.getService<CommerceOrderingServiceClient>(
        'OrderingService',
      );
  }

  requestOrderCancellation(request: RequestOrderCancellationRequest) {
    return this.unary(
      (metadata) =>
        this.orderingService.requestOrderCancellation(request, metadata),
      REFUND_DESTINATION_RPC_TIMEOUT_MS,
    );
  }

  decideOrderCancellation(request: DecideOrderCancellationRequest) {
    return this.unary((metadata) =>
      this.orderingService.decideOrderCancellation(request, metadata),
    );
  }

  resumeOrderCancellation(request: ResumeOrderCancellationRequest) {
    return this.unary((metadata) =>
      this.orderingService.resumeOrderCancellation(request, metadata),
    );
  }

  getOrderCancellation(request: GetOrderCancellationRequest) {
    return this.unary((metadata) =>
      this.orderingService.getOrderCancellation(request, metadata),
    );
  }

  getPaymentReceipt(
    request: GetPaymentReceiptRequest,
  ): Promise<PaymentReceiptDetail> {
    return this.unary((metadata) =>
      this.orderingService.getPaymentReceipt(request, metadata),
    );
  }

  getOrderInvoice(
    request: GetOrderInvoiceRequest,
  ): Promise<OrderInvoiceDetail> {
    return this.unary((metadata) =>
      this.orderingService.getOrderInvoice(request, metadata),
    );
  }

  createRefundRequest(
    request: CreateRefundRequestMessage,
  ): Promise<CreateRefundResponse> {
    return this.unary(
      (metadata) => this.orderingService.createRefundRequest(request, metadata),
      REFUND_DESTINATION_RPC_TIMEOUT_MS,
    );
  }

  listMyRefundDestinations(
    request: ListRefundDestinationsRequest,
  ): Promise<ListRefundDestinationsResponse> {
    return this.unary(
      (metadata) =>
        this.orderingService.listMyRefundDestinations(request, metadata),
      REFUND_DESTINATION_RPC_TIMEOUT_MS,
    );
  }

  listRefundDestinations(
    request: ListRefundDestinationsRequest,
  ): Promise<ListRefundDestinationsResponse> {
    return this.unary(
      (metadata) =>
        this.orderingService.listRefundDestinations(request, metadata),
      REFUND_DESTINATION_RPC_TIMEOUT_MS,
    );
  }

  previewRefundPayout(
    request: PreviewRefundPayoutRequest,
  ): Promise<RefundPayoutPreview> {
    return this.unary(
      (metadata) => this.orderingService.previewRefundPayout(request, metadata),
      REFUND_PAYOUT_RPC_TIMEOUT_MS,
    );
  }

  createRefundPayout(
    request: CreateRefundPayoutRequest,
  ): Promise<RefundPayoutView> {
    return this.unary(
      (metadata) => this.orderingService.createRefundPayout(request, metadata),
      REFUND_PAYOUT_RPC_TIMEOUT_MS,
    );
  }

  getPayoutWalletBalance(request: GetPayoutWalletBalanceRequest) {
    return this.unary((metadata) =>
      this.orderingService.getPayoutWalletBalance(request, metadata),
    );
  }

  listRefundPayouts(request: ListRefundPayoutsRequest) {
    return this.unary((metadata) =>
      this.orderingService.listRefundPayouts(request, metadata),
    );
  }

  refreshRefundPayout(
    request: RefreshRefundPayoutRequest,
  ): Promise<RefundPayoutView> {
    return this.unary(
      (metadata) => this.orderingService.refreshRefundPayout(request, metadata),
      REFUND_DESTINATION_RPC_TIMEOUT_MS,
    );
  }

  getReturnRefundLimit(request: GetReturnRefundLimitRequest) {
    return this.unary((metadata) =>
      this.orderingService.getReturnRefundLimit(request, metadata),
    );
  }

  manageClaimServiceQuote(request: ManageClaimServiceQuoteRequest) {
    return this.unary((metadata) =>
      this.orderingService.manageClaimServiceQuote(request, metadata),
    );
  }

  previewClaimServiceQuote(request: PreviewClaimServiceQuoteRequest) {
    return this.unary((metadata) =>
      this.orderingService.previewClaimServiceQuote(request, metadata),
    );
  }

  declineClaimServiceQuote(request: DeclineClaimServiceQuoteRequest) {
    return this.unary((metadata) =>
      this.orderingService.declineClaimServiceQuote(request, metadata),
    );
  }

  listAdminPayments(request: ListAdminPaymentsRequest) {
    return this.unary((metadata) =>
      this.orderingService.listAdminPayments(request, metadata),
    );
  }

  getAdminPaymentSummary(request: GetAdminPaymentSummaryRequest) {
    return this.unary((metadata) =>
      this.orderingService.getAdminPaymentSummary(request, metadata),
    );
  }

  recordRefundSettlementEvidence(
    request: RecordRefundSettlementEvidenceRequest,
  ) {
    return this.unary((metadata) =>
      this.orderingService.recordRefundSettlementEvidence(request, metadata),
    );
  }

  confirmRefundSettlement(request: ConfirmRefundSettlementRequest) {
    return this.unary((metadata) =>
      this.orderingService.confirmRefundSettlement(request, metadata),
    );
  }

  listClaimQuotes(
    request: ListClaimQuotesRequest,
  ): Promise<ListClaimQuotesResponse> {
    return this.unary((metadata) =>
      this.orderingService.listClaimQuotes(request, metadata),
    );
  }

  listClaimPayments(
    request: ListClaimPaymentsRequest,
  ): Promise<ListClaimPaymentsResponse> {
    return this.unary((metadata) =>
      this.orderingService.listClaimPayments(request, metadata),
    );
  }

  listAdminClaimQuotes(
    request: ListAdminClaimQuotesRequest,
  ): Promise<ListAdminClaimQuotesResponse> {
    return this.unary((metadata) =>
      this.orderingService.listAdminClaimQuotes(request, metadata),
    );
  }

  acceptServiceQuote(
    request: AcceptServiceQuoteRequest,
  ): Promise<AcceptServiceQuoteResponse> {
    return this.unary((metadata) =>
      this.orderingService.acceptServiceQuote(request, metadata),
    );
  }

  reconcilePaymentTransaction(
    request: ReconcilePaymentTransactionRequest,
  ): Promise<PaymentTransactionDetail> {
    return this.unary((metadata) =>
      this.orderingService.reconcilePaymentTransaction(request, metadata),
    );
  }

  createClaimPaymentLink(
    request: CreateClaimPaymentLinkRequest,
  ): Promise<PaymentLinkResponse> {
    return this.unary((metadata) =>
      this.orderingService.createClaimPaymentLink(request, metadata),
    );
  }
}

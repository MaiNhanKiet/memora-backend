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
  CancelOrderRequest,
  RequestOrderCancellationRequest,
  DecideOrderCancellationRequest,
  ResumeOrderCancellationRequest,
  RetryProductionLockRequest,
  GetOrderCancellationRequest,
  RecordStoreCashPaymentRequest,
  CancelOrderResponse,
  CommerceOrderingServiceClient,
  ConfirmFinalQuoteRequest,
  ConfirmFinalQuoteResponse,
  CreateClaimPaymentLinkRequest,
  CreateFinalQuoteRequest,
  CreateOrderPaymentLinkRequest,
  CreateOrderRequest,
  CreateOrderResponse,
  CreateRefundRequestMessage,
  CreateRefundResponse,
  GetReturnRefundLimitRequest,
  FullQuoteDetail,
  GetAdminOrderDetailsRequest,
  GetAdminOrderDetailsResponse,
  GetOrderByIdRequest,
  GetOrderByIdResponse,
  GetOrderFinalConfirmationsRequest,
  GetOrderFinalConfirmationsResponse,
  GetOrderInvoiceRequest,
  GetOrderPaymentByIdRequest,
  GetOrderQuoteByIdRequest,
  GetOrderTimelineRequest,
  GetOrderTimelineResponse,
  GetPaymentReceiptRequest,
  GetRingItemDetailsRequest,
  GetRingItemDetailsResponse,
  ListAdminOrdersRequest,
  ListAdminOrdersResponse,
  ListAdminClaimQuotesRequest,
  ListAdminClaimQuotesResponse,
  ListClaimPaymentsRequest,
  ListClaimPaymentsResponse,
  ListClaimQuotesRequest,
  ListClaimQuotesResponse,
  ListOrderPaymentsRequest,
  ListOrderPaymentsResponse,
  ListOrderQuotesRequest,
  ListOrderQuotesResponse,
  ListGuestIdentityOrdersRequest,
  ListOrdersRequest,
  ListOrdersResponse,
  ListRingItemVersionsRequest,
  ListRingItemVersionsResponse,
  OrderInvoiceDetail,
  PaymentLinkResponse,
  PreviewFinalQuoteRequest,
  PreviewFinalQuoteResponse,
  PaymentReceiptDetail,
  PaymentTransactionDetail,
  PayosWebhookRequest,
  PayosWebhookResponse,
  PublishFinalQuoteRequest,
  ReconcilePaymentTransactionRequest,
  RejectFinalQuoteRequest,
  RejectFinalQuoteResponse,
  UpdateCurrentRingItemVersionRequest,
  OpenRingItemDesignDraftRequest,
  DiscardRingItemDesignDraftRequest,
  ConfirmRingItemDesignRequest,
  ConfirmRingItemDesignResponse,
  RingItemVersionStatusResponse,
  UpdateCurrentRingItemVersionResponse,
  UpdateFinalQuoteRequest,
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

  createOrder(request: CreateOrderRequest): Promise<CreateOrderResponse> {
    return this.unary((metadata) =>
      this.orderingService.createOrder(request, metadata),
    );
  }

  listOrders(request: ListOrdersRequest): Promise<ListOrdersResponse> {
    return this.unary((metadata) =>
      this.orderingService.listOrders(request, metadata),
    );
  }

  listGuestIdentityOrders(
    request: ListGuestIdentityOrdersRequest,
  ): Promise<ListOrdersResponse> {
    return this.unary((metadata) =>
      this.orderingService.listGuestIdentityOrders(request, metadata),
    );
  }

  getOrderById(request: GetOrderByIdRequest): Promise<GetOrderByIdResponse> {
    return this.unary((metadata) =>
      this.orderingService.getOrderById(request, metadata),
    );
  }

  getOrderTimeline(
    request: GetOrderTimelineRequest,
  ): Promise<GetOrderTimelineResponse> {
    return this.unary((metadata) =>
      this.orderingService.getOrderTimeline(request, metadata),
    );
  }

  getRingItemDetails(
    request: GetRingItemDetailsRequest,
  ): Promise<GetRingItemDetailsResponse> {
    return this.unary((metadata) =>
      this.orderingService.getRingItemDetails(request, metadata),
    );
  }

  listAdminOrders(
    request: ListAdminOrdersRequest,
  ): Promise<ListAdminOrdersResponse> {
    return this.unary((metadata) =>
      this.orderingService.listAdminOrders(request, metadata),
    );
  }

  getAdminOrderDetails(
    request: GetAdminOrderDetailsRequest,
  ): Promise<GetAdminOrderDetailsResponse> {
    return this.unary((metadata) =>
      this.orderingService.getAdminOrderDetails(request, metadata),
    );
  }

  getAdminOrderActionCounts() {
    return this.unary((metadata) =>
      this.orderingService.getAdminOrderActionCounts({}, metadata),
    );
  }

  listAdminOrderEvents(orderId: string) {
    return this.unary((metadata) =>
      this.orderingService.listAdminOrderEvents({ orderId }, metadata),
    );
  }

  listRingItemVersions(
    request: ListRingItemVersionsRequest,
  ): Promise<ListRingItemVersionsResponse> {
    return this.unary((metadata) =>
      this.orderingService.listRingItemVersions(request, metadata),
    );
  }

  updateCurrentRingItemVersion(
    request: UpdateCurrentRingItemVersionRequest,
  ): Promise<UpdateCurrentRingItemVersionResponse> {
    return this.unary((metadata) =>
      this.orderingService.updateCurrentRingItemVersion(request, metadata),
    );
  }

  openRingItemDesignDraft(
    request: OpenRingItemDesignDraftRequest,
  ): Promise<RingItemVersionStatusResponse> {
    return this.unary((metadata) =>
      this.orderingService.openRingItemDesignDraft(request, metadata),
    );
  }

  discardRingItemDesignDraft(
    request: DiscardRingItemDesignDraftRequest,
  ): Promise<RingItemVersionStatusResponse> {
    return this.unary((metadata) =>
      this.orderingService.discardRingItemDesignDraft(request, metadata),
    );
  }

  confirmRingItemDesign(
    request: ConfirmRingItemDesignRequest,
  ): Promise<ConfirmRingItemDesignResponse> {
    return this.unary((metadata) =>
      this.orderingService.confirmRingItemDesign(request, metadata),
    );
  }

  listOrderQuotes(
    request: ListOrderQuotesRequest,
  ): Promise<ListOrderQuotesResponse> {
    return this.unary((metadata) =>
      this.orderingService.listOrderQuotes(request, metadata),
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

  retryProductionLock(request: RetryProductionLockRequest) {
    return this.unary((metadata) =>
      this.orderingService.retryProductionLock(request, metadata),
    );
  }

  getOrderCancellation(request: GetOrderCancellationRequest) {
    return this.unary((metadata) =>
      this.orderingService.getOrderCancellation(request, metadata),
    );
  }

  recordStoreCashPayment(request: RecordStoreCashPaymentRequest) {
    return this.unary((metadata) =>
      this.orderingService.recordStoreCashPayment(request, metadata),
    );
  }

  cancelOrder(request: CancelOrderRequest): Promise<CancelOrderResponse> {
    return this.unary((metadata) =>
      this.orderingService.cancelOrder(request, metadata),
    );
  }

  previewFinalQuote(
    request: PreviewFinalQuoteRequest,
  ): Promise<PreviewFinalQuoteResponse> {
    return this.unary((metadata) =>
      this.orderingService.previewFinalQuote(request, metadata),
    );
  }

  createFinalQuote(request: CreateFinalQuoteRequest): Promise<FullQuoteDetail> {
    return this.unary((metadata) =>
      this.orderingService.createFinalQuote(request, metadata),
    );
  }

  updateFinalQuote(request: UpdateFinalQuoteRequest): Promise<FullQuoteDetail> {
    return this.unary((metadata) =>
      this.orderingService.updateFinalQuote(request, metadata),
    );
  }

  publishFinalQuote(
    request: PublishFinalQuoteRequest,
  ): Promise<FullQuoteDetail> {
    return this.unary((metadata) =>
      this.orderingService.publishFinalQuote(request, metadata),
    );
  }

  getOrderQuoteById(
    request: GetOrderQuoteByIdRequest,
  ): Promise<FullQuoteDetail> {
    return this.unary((metadata) =>
      this.orderingService.getOrderQuoteById(request, metadata),
    );
  }

  confirmFinalQuote(
    request: ConfirmFinalQuoteRequest,
  ): Promise<ConfirmFinalQuoteResponse> {
    return this.unary((metadata) =>
      this.orderingService.confirmFinalQuote(request, metadata),
    );
  }

  rejectFinalQuote(
    request: RejectFinalQuoteRequest,
  ): Promise<RejectFinalQuoteResponse> {
    return this.unary((metadata) =>
      this.orderingService.rejectFinalQuote(request, metadata),
    );
  }

  getOrderFinalConfirmations(
    request: GetOrderFinalConfirmationsRequest,
  ): Promise<GetOrderFinalConfirmationsResponse> {
    return this.unary((metadata) =>
      this.orderingService.getOrderFinalConfirmations(request, metadata),
    );
  }

  listOrderPayments(
    request: ListOrderPaymentsRequest,
  ): Promise<ListOrderPaymentsResponse> {
    return this.unary((metadata) =>
      this.orderingService.listOrderPayments(request, metadata),
    );
  }

  getOrderPaymentById(
    request: GetOrderPaymentByIdRequest,
  ): Promise<PaymentTransactionDetail> {
    return this.unary((metadata) =>
      this.orderingService.getOrderPaymentById(request, metadata),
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

  createOrderPaymentLink(
    request: CreateOrderPaymentLinkRequest,
  ): Promise<PaymentLinkResponse> {
    return this.unary((metadata) =>
      this.orderingService.createOrderPaymentLink(request, metadata),
    );
  }

  processPayosWebhook(
    request: PayosWebhookRequest,
  ): Promise<PayosWebhookResponse> {
    return this.unary((metadata) =>
      this.orderingService.processPayosWebhook(request, metadata),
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

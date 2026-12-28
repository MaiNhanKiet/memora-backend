import type {
  ManageClaimServiceQuoteRequest,
  PreviewClaimServiceQuoteRequest,
  DeclineClaimServiceQuoteRequest,
  ListAdminPaymentsRequest,
  GetAdminPaymentSummaryRequest,
  GetClaimFinanceStatusRequest,
  RecordRefundSettlementEvidenceRequest,
  ConfirmRefundSettlementRequest,
  GetAdminOrderActionCountsResponse,
  ListAdminOrderEventsRequest,
  ListAdminOrderEventsResponse,
} from '@app/contracts';
import { OrderCancellationUseCases } from '../application/order-cancellation.use-cases';
import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type { CheckDeliveryPaymentCutoffRequest } from '@app/contracts';
import type { SwitchReturnedDeliveryToPickupRequest } from '@app/contracts';
import { CheckDeliveryPaymentCutoffUseCase } from '../application/check-delivery-payment-cutoff.use-case';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import { COMMERCE_RING_ITEM_REVIEW_SERVICE_NAME } from '@app/contracts';
import {
  ConfirmRingItemDesignUseCase,
  DiscardRingItemDesignDraftUseCase,
  OpenRingItemDesignDraftUseCase,
} from '../application/ring-item-design.use-cases';
import type {
  ConfirmRingItemDesignRequest,
  ConfirmRingItemDesignResponse,
  DiscardRingItemDesignDraftRequest,
  OpenRingItemDesignDraftRequest,
  CreateRingItemVersionFromCurrentRequest,
  RingItemVersionStatusResponse,
  GetOrderProductionContextRequest,
  MarkOrderProductionStartedRequest,
  AcceptServiceQuoteRequest,
  AcceptServiceQuoteResponse,
  ApplyRingItemReviewTransitionRequest,
  ApplyRingItemReviewTransitionResponse,
  CancelOrderRequest,
  CancelOrderResponse,
  RequestOrderCancellationRequest,
  CancelUnclaimedOrderRequest,
  DecideOrderCancellationRequest,
  ResumeOrderCancellationRequest,
  RetryProductionLockRequest,
  GetOrderCancellationRequest,
  RecordStoreCashPaymentRequest,
  CompleteOrderAfterHandoverRequest,
  GetOrderDeliveryContextRequest,
  GetOrderNumbersRequest,
  GetOrderNumbersResponse,
  GetPickupOrderContextRequest,
  GetPickupOrderContextResponse,
  GetSoldRingEntitlementContextRequest,
  GetSoldRingEntitlementContextResponse,
  BeginHandoverRecoveryRequest,
  MarkOrderReadyForHandoverRequest,
  OrderHandoverTransitionResponse,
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
  GetOrderPersonalizationContextRequest,
  GetMemoryContentEligibilityRequest,
  GetOrderPersonalizationContextResponse,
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
  PreviewFinalQuoteRequest,
  PreviewFinalQuoteResponse,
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
  OrderingServiceHandler,
  PaymentLinkResponse,
  PaymentReceiptDetail,
  PaymentTransactionDetail,
  PayosWebhookRequest,
  PayosWebhookResponse,
  PublishFinalQuoteRequest,
  ReconcilePaymentTransactionRequest,
  RejectFinalQuoteRequest,
  RejectFinalQuoteResponse,
  UpdateCurrentRingItemVersionRequest,
  UpdateCurrentRingItemVersionResponse,
  UpdateFinalQuoteRequest,
} from '@app/contracts';
import { RecordStoreCashPaymentUseCase } from '../application/store-cash-payment.use-cases';
import { OrderPaymentActionsUseCases } from '../application/order-payment-actions.use-cases';
import { ProductionAuthorizationUseCases } from '../application/production-authorization.use-cases';
import { CreateRingItemVersionFromCurrentUseCase } from '../application/create-ring-item-version-from-current.use-case';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { ApplyRingItemReviewTransitionUseCase } from '../application/apply-ring-item-review-transition.use-case';
import { ClaimFinanceUseCases } from '../application/claim-finance.use-cases';
import { OrderHandoverUseCases } from '../application/order-handover.use-cases';
import {
  AcceptServiceQuoteUseCase,
  ListAdminClaimQuotesUseCase,
  ListClaimPaymentsUseCase,
  ListClaimQuotesUseCase,
} from '../application/claim-quote.use-cases';
import { CreateOrderUseCase } from '../application/create-order.use-case';
import {
  ConfirmFinalQuoteUseCase,
  CreateFinalQuoteUseCase,
  PreviewFinalQuoteUseCase,
  PublishFinalQuoteUseCase,
  RejectFinalQuoteUseCase,
  UpdateFinalQuoteUseCase,
} from '../application/final-quote.use-cases';
import { CancelOrderUseCase } from '../application/order-lifecycle.use-cases';
import {
  GetAdminOrderDetailsUseCase,
  GetOrderByIdUseCase,
  GetOrderPersonalizationContextUseCase,
  GetOrderTimelineUseCase,
  ListAdminOrdersUseCase,
  GetAdminOrderActionCountsUseCase,
  ListAdminOrderEventsUseCase,
  ListGuestIdentityOrdersUseCase,
  ListOrdersUseCase,
} from '../application/order-query.use-cases';
import {
  GetOrderFinalConfirmationsUseCase,
  GetOrderQuoteByIdUseCase,
  ListOrderQuotesUseCase,
} from '../application/order-quote-query.use-cases';
import {
  CreateRefundRequestUseCase,
  GetOrderInvoiceUseCase,
  GetOrderPaymentByIdUseCase,
  GetPaymentReceiptUseCase,
  ListOrderPaymentsUseCase,
} from '../application/payment-query-and-refund.use-cases';
import {
  CreateClaimPaymentLinkUseCase,
  CreateOrderPaymentLinkUseCase,
  ProcessPayosWebhookUseCase,
  ReconcilePaymentTransactionUseCase,
} from '../application/payos-payment.use-cases';
import { RefundDestinationsUseCases } from '../application/refund-destinations.use-cases';
import {
  GetRingItemDetailsUseCase,
  ListRingItemVersionsUseCase,
  UpdateCurrentRingItemVersionUseCase,
} from '../application/ring-item.use-cases';

/** Thin gRPC adapter. Actor parsing and resource authorization live in the use cases. */
@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class OrderingGrpcController implements OrderingServiceHandler {
  @GrpcMethod('OrderingService', 'GetMemoryContentEligibility')
  getMemoryContentEligibility(request: GetMemoryContentEligibilityRequest) {
    return this.getRingItemDetailsUseCase.getMemoryContentEligibility(request);
  }

  constructor(
    private readonly createRingItemVersionFromCurrentUseCase: CreateRingItemVersionFromCurrentUseCase,
    private readonly openDesignDraft: OpenRingItemDesignDraftUseCase,
    private readonly discardDesignDraft: DiscardRingItemDesignDraftUseCase,
    private readonly confirmDesign: ConfirmRingItemDesignUseCase,
    private readonly productionAuthorization: ProductionAuthorizationUseCases,
    private readonly claimFinance: ClaimFinanceUseCases,
    private readonly orderHandover: OrderHandoverUseCases,
    private readonly createOrderUseCase: CreateOrderUseCase,
    private readonly listOrdersUseCase: ListOrdersUseCase,
    private readonly listGuestIdentityOrdersUseCase: ListGuestIdentityOrdersUseCase,
    private readonly getOrderByIdUseCase: GetOrderByIdUseCase,
    private readonly getOrderTimelineUseCase: GetOrderTimelineUseCase,
    private readonly getRingItemDetailsUseCase: GetRingItemDetailsUseCase,
    private readonly listAdminOrdersUseCase: ListAdminOrdersUseCase,
    private readonly getAdminOrderActionCountsUseCase: GetAdminOrderActionCountsUseCase,
    private readonly listAdminOrderEventsUseCase: ListAdminOrderEventsUseCase,
    private readonly getAdminOrderDetailsUseCase: GetAdminOrderDetailsUseCase,
    private readonly listRingItemVersionsUseCase: ListRingItemVersionsUseCase,
    private readonly updateCurrentRingItemVersionUseCase: UpdateCurrentRingItemVersionUseCase,
    private readonly applyRingItemReviewTransitionUseCase: ApplyRingItemReviewTransitionUseCase,
    private readonly listOrderQuotesUseCase: ListOrderQuotesUseCase,
    private readonly getOrderPersonalizationContextUseCase: GetOrderPersonalizationContextUseCase,
    private readonly cancelOrderUseCase: CancelOrderUseCase,
    private readonly cancellation: OrderCancellationUseCases,
    private readonly paymentActions: OrderPaymentActionsUseCases,
    private readonly storeCash: RecordStoreCashPaymentUseCase,
    private readonly createFinalQuoteUseCase: CreateFinalQuoteUseCase,
    private readonly previewFinalQuoteUseCase: PreviewFinalQuoteUseCase,
    private readonly updateFinalQuoteUseCase: UpdateFinalQuoteUseCase,
    private readonly publishFinalQuoteUseCase: PublishFinalQuoteUseCase,
    private readonly getOrderQuoteByIdUseCase: GetOrderQuoteByIdUseCase,
    private readonly confirmFinalQuoteUseCase: ConfirmFinalQuoteUseCase,
    private readonly rejectFinalQuoteUseCase: RejectFinalQuoteUseCase,
    private readonly getOrderFinalConfirmationsUseCase: GetOrderFinalConfirmationsUseCase,
    private readonly listOrderPaymentsUseCase: ListOrderPaymentsUseCase,
    private readonly getOrderPaymentByIdUseCase: GetOrderPaymentByIdUseCase,
    private readonly getPaymentReceiptUseCase: GetPaymentReceiptUseCase,
    private readonly getOrderInvoiceUseCase: GetOrderInvoiceUseCase,
    private readonly createRefundRequestUseCase: CreateRefundRequestUseCase,
    private readonly listClaimQuotesUseCase: ListClaimQuotesUseCase,
    private readonly listClaimPaymentsUseCase: ListClaimPaymentsUseCase,
    private readonly listAdminClaimQuotesUseCase: ListAdminClaimQuotesUseCase,
    private readonly acceptServiceQuoteUseCase: AcceptServiceQuoteUseCase,
    private readonly createOrderPaymentLinkUseCase: CreateOrderPaymentLinkUseCase,
    private readonly processPayosWebhookUseCase: ProcessPayosWebhookUseCase,
    private readonly reconcilePaymentTransactionUseCase: ReconcilePaymentTransactionUseCase,
    private readonly createClaimPaymentLinkUseCase: CreateClaimPaymentLinkUseCase,
    private readonly deliveryPaymentCutoff: CheckDeliveryPaymentCutoffUseCase,
    private readonly refundDestinations: RefundDestinationsUseCases,
  ) {}

  @GrpcMethod('OrderingService', 'CheckDeliveryPaymentCutoff')
  checkDeliveryPaymentCutoff(request: CheckDeliveryPaymentCutoffRequest) {
    return this.deliveryPaymentCutoff.execute(request);
  }

  @GrpcMethod('OrderingService', 'SwitchReturnedDeliveryToPickup')
  switchReturnedDeliveryToPickup(
    request: SwitchReturnedDeliveryToPickupRequest,
  ) {
    return this.orderHandover.switchReturnedDeliveryToPickup(request);
  }

  @GrpcMethod('OrderingService', 'GetPickupOrderContext')
  getPickupOrderContext(
    request: GetPickupOrderContextRequest,
  ): Promise<GetPickupOrderContextResponse> {
    return this.orderHandover.getContext(request);
  }

  @GrpcMethod('OrderingService', 'GetOrderNumbers')
  getOrderNumbers(
    request: GetOrderNumbersRequest,
  ): Promise<GetOrderNumbersResponse> {
    return this.orderHandover.getOrderNumbers(request);
  }

  @GrpcMethod('OrderingService', 'GetOrderDeliveryContext')
  getOrderDeliveryContext(request: GetOrderDeliveryContextRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.orderHandover.getDeliveryContext(request.orderId);
  }

  @GrpcMethod('OrderingService', 'GetSoldRingEntitlementContext')
  getSoldRingEntitlementContext(
    request: GetSoldRingEntitlementContextRequest,
  ): Promise<GetSoldRingEntitlementContextResponse> {
    return this.orderHandover.getSoldRingEntitlements(request);
  }

  @GrpcMethod('OrderingService', 'BeginHandoverRecovery')
  beginHandoverRecovery(request: BeginHandoverRecoveryRequest) {
    return this.orderHandover.beginRecovery(request);
  }

  @GrpcMethod('OrderingService', 'MarkOrderReadyForHandover')
  markOrderReadyForHandover(
    request: MarkOrderReadyForHandoverRequest,
  ): Promise<OrderHandoverTransitionResponse> {
    return this.orderHandover.markReady(request);
  }

  @GrpcMethod('OrderingService', 'CompleteOrderAfterHandover')
  completeOrderAfterHandover(
    request: CompleteOrderAfterHandoverRequest,
  ): Promise<OrderHandoverTransitionResponse> {
    return this.orderHandover.complete(request);
  }

  @GrpcMethod('OrderingService', 'GetOrderProductionContext')
  getOrderProductionContext(request: GetOrderProductionContextRequest) {
    return this.productionAuthorization.getContext(request.orderId);
  }

  @GrpcMethod('OrderingService', 'MarkOrderProductionStarted')
  markOrderProductionStarted(request: MarkOrderProductionStartedRequest) {
    return this.productionAuthorization.markStarted(request);
  }

  @GrpcMethod('OrderingService', 'CreateOrder')
  createOrder(request: CreateOrderRequest): Promise<CreateOrderResponse> {
    return this.createOrderUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'ListOrders')
  listOrders(request: ListOrdersRequest): Promise<ListOrdersResponse> {
    return this.listOrdersUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'ListGuestIdentityOrders')
  listGuestIdentityOrders(
    request: ListGuestIdentityOrdersRequest,
  ): Promise<ListOrdersResponse> {
    return this.listGuestIdentityOrdersUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'GetOrderById')
  getOrderById(request: GetOrderByIdRequest): Promise<GetOrderByIdResponse> {
    return this.getOrderByIdUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'GetOrderTimeline')
  getOrderTimeline(
    request: GetOrderTimelineRequest,
  ): Promise<GetOrderTimelineResponse> {
    return this.getOrderTimelineUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'GetRingItemDetails')
  getRingItemDetails(
    request: GetRingItemDetailsRequest,
  ): Promise<GetRingItemDetailsResponse> {
    return this.getRingItemDetailsUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'GetAdminOrderActionCounts')
  getAdminOrderActionCounts(): Promise<GetAdminOrderActionCountsResponse> {
    return this.getAdminOrderActionCountsUseCase.execute();
  }

  @GrpcMethod('OrderingService', 'ListAdminOrderEvents')
  listAdminOrderEvents(
    request: ListAdminOrderEventsRequest,
  ): Promise<ListAdminOrderEventsResponse> {
    return this.listAdminOrderEventsUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'ListAdminOrders')
  listAdminOrders(
    request: ListAdminOrdersRequest,
  ): Promise<ListAdminOrdersResponse> {
    return this.listAdminOrdersUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'GetAdminOrderDetails')
  getAdminOrderDetails(
    request: GetAdminOrderDetailsRequest,
  ): Promise<GetAdminOrderDetailsResponse> {
    return this.getAdminOrderDetailsUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'ListRingItemVersions')
  listRingItemVersions(
    request: ListRingItemVersionsRequest,
  ): Promise<ListRingItemVersionsResponse> {
    return this.listRingItemVersionsUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'CreateRingItemVersionFromCurrent')
  createRingItemVersionFromCurrent(
    request: CreateRingItemVersionFromCurrentRequest,
  ): Promise<RingItemVersionStatusResponse> {
    return this.createRingItemVersionFromCurrentUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'OpenRingItemDesignDraft')
  openRingItemDesignDraft(
    request: OpenRingItemDesignDraftRequest,
  ): Promise<RingItemVersionStatusResponse> {
    return this.openDesignDraft.execute(request);
  }

  @GrpcMethod('OrderingService', 'DiscardRingItemDesignDraft')
  discardRingItemDesignDraft(
    request: DiscardRingItemDesignDraftRequest,
  ): Promise<RingItemVersionStatusResponse> {
    return this.discardDesignDraft.execute(request);
  }

  @GrpcMethod('OrderingService', 'ConfirmRingItemDesign')
  confirmRingItemDesign(
    request: ConfirmRingItemDesignRequest,
  ): Promise<ConfirmRingItemDesignResponse> {
    return this.confirmDesign.execute(request);
  }

  @GrpcMethod('OrderingService', 'UpdateCurrentRingItemVersion')
  updateCurrentRingItemVersion(
    request: UpdateCurrentRingItemVersionRequest,
  ): Promise<UpdateCurrentRingItemVersionResponse> {
    return this.updateCurrentRingItemVersionUseCase.execute(request);
  }

  @GrpcMethod(
    COMMERCE_RING_ITEM_REVIEW_SERVICE_NAME,
    'ApplyRingItemReviewTransition',
  )
  applyRingItemReviewTransition(
    request: ApplyRingItemReviewTransitionRequest,
  ): Promise<ApplyRingItemReviewTransitionResponse> {
    return this.applyRingItemReviewTransitionUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'ListOrderQuotes')
  listOrderQuotes(
    request: ListOrderQuotesRequest,
  ): Promise<ListOrderQuotesResponse> {
    return this.listOrderQuotesUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'GetOrderPersonalizationContext')
  getOrderPersonalizationContext(
    request: GetOrderPersonalizationContextRequest,
  ): Promise<GetOrderPersonalizationContextResponse> {
    return this.getOrderPersonalizationContextUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'RequestOrderCancellation')
  requestOrderCancellation(request: RequestOrderCancellationRequest) {
    return this.cancellation.request(request);
  }

  @GrpcMethod('OrderingService', 'DecideOrderCancellation')
  decideOrderCancellation(request: DecideOrderCancellationRequest) {
    return this.cancellation.decide(request);
  }

  @GrpcMethod('OrderingService', 'ResumeOrderCancellation')
  resumeOrderCancellation(request: ResumeOrderCancellationRequest) {
    return this.cancellation.resume(request);
  }

  @GrpcMethod('OrderingService', 'RetryProductionLock')
  retryProductionLock(request: RetryProductionLockRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.paymentActions.retryProductionLock(request.orderId);
  }

  @GrpcMethod('OrderingService', 'CancelUnclaimedOrder')
  cancelUnclaimedOrder(request: CancelUnclaimedOrderRequest) {
    return this.cancellation.cancelUnclaimed(request);
  }

  @GrpcMethod('OrderingService', 'GetOrderCancellation')
  getOrderCancellation(request: GetOrderCancellationRequest) {
    return this.cancellation.read(request);
  }

  @GrpcMethod('OrderingService', 'RecordStoreCashPayment')
  recordStoreCashPayment(request: RecordStoreCashPaymentRequest) {
    return this.storeCash.execute(request);
  }

  @GrpcMethod('OrderingService', 'CancelOrder')
  cancelOrder(request: CancelOrderRequest): Promise<CancelOrderResponse> {
    return this.cancelOrderUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'CreateFinalQuote')
  createFinalQuote(request: CreateFinalQuoteRequest): Promise<FullQuoteDetail> {
    return this.createFinalQuoteUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'PreviewFinalQuote')
  previewFinalQuote(
    request: PreviewFinalQuoteRequest,
  ): Promise<PreviewFinalQuoteResponse> {
    return this.previewFinalQuoteUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'UpdateFinalQuote')
  updateFinalQuote(request: UpdateFinalQuoteRequest): Promise<FullQuoteDetail> {
    return this.updateFinalQuoteUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'PublishFinalQuote')
  publishFinalQuote(
    request: PublishFinalQuoteRequest,
  ): Promise<FullQuoteDetail> {
    return this.publishFinalQuoteUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'GetOrderQuoteById')
  getOrderQuoteById(
    request: GetOrderQuoteByIdRequest,
  ): Promise<FullQuoteDetail> {
    return this.getOrderQuoteByIdUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'ConfirmFinalQuote')
  confirmFinalQuote(
    request: ConfirmFinalQuoteRequest,
  ): Promise<ConfirmFinalQuoteResponse> {
    return this.confirmFinalQuoteUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'RejectFinalQuote')
  rejectFinalQuote(
    request: RejectFinalQuoteRequest,
  ): Promise<RejectFinalQuoteResponse> {
    return this.rejectFinalQuoteUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'GetOrderFinalConfirmations')
  getOrderFinalConfirmations(
    request: GetOrderFinalConfirmationsRequest,
  ): Promise<GetOrderFinalConfirmationsResponse> {
    return this.getOrderFinalConfirmationsUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'ListOrderPayments')
  listOrderPayments(
    request: ListOrderPaymentsRequest,
  ): Promise<ListOrderPaymentsResponse> {
    return this.listOrderPaymentsUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'GetOrderPaymentById')
  getOrderPaymentById(
    request: GetOrderPaymentByIdRequest,
  ): Promise<PaymentTransactionDetail> {
    return this.getOrderPaymentByIdUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'GetPaymentReceipt')
  getPaymentReceipt(
    request: GetPaymentReceiptRequest,
  ): Promise<PaymentReceiptDetail> {
    return this.getPaymentReceiptUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'GetOrderInvoice')
  getOrderInvoice(
    request: GetOrderInvoiceRequest,
  ): Promise<OrderInvoiceDetail> {
    return this.getOrderInvoiceUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'CreateRefundRequest')
  createRefundRequest(
    request: CreateRefundRequestMessage,
  ): Promise<CreateRefundResponse> {
    // C3: validates the Store staff refund destination, then creates the refund.
    return this.refundDestinations.createStaffRefund(request);
  }

  @GrpcMethod('OrderingService', 'GetReturnRefundLimit')
  getReturnRefundLimit(request: GetReturnRefundLimitRequest) {
    return this.createRefundRequestUseCase.getLimit(request);
  }

  @GrpcMethod('OrderingService', 'ManageClaimServiceQuote')
  manageClaimServiceQuote(request: ManageClaimServiceQuoteRequest) {
    return this.claimFinance.manage(request);
  }

  @GrpcMethod('OrderingService', 'PreviewClaimServiceQuote')
  previewClaimServiceQuote(request: PreviewClaimServiceQuoteRequest) {
    return this.claimFinance.preview(request);
  }

  @GrpcMethod('OrderingService', 'DeclineClaimServiceQuote')
  declineClaimServiceQuote(request: DeclineClaimServiceQuoteRequest) {
    return this.claimFinance.decline(request);
  }

  @GrpcMethod('OrderingService', 'ListAdminPayments')
  listAdminPayments(request: ListAdminPaymentsRequest) {
    return this.claimFinance.list(request);
  }

  @GrpcMethod('OrderingService', 'GetAdminPaymentSummary')
  getAdminPaymentSummary(request: GetAdminPaymentSummaryRequest) {
    return this.claimFinance.summary(request);
  }

  @GrpcMethod('OrderingService', 'GetClaimFinanceStatus')
  getClaimFinanceStatus(request: GetClaimFinanceStatusRequest) {
    return this.claimFinance.status(request.claimId);
  }

  @GrpcMethod('OrderingService', 'RecordRefundSettlementEvidence')
  recordRefundSettlementEvidence(
    request: RecordRefundSettlementEvidenceRequest,
  ) {
    return this.claimFinance.record(request);
  }

  @GrpcMethod('OrderingService', 'ConfirmRefundSettlement')
  confirmRefundSettlement(request: ConfirmRefundSettlementRequest) {
    return this.claimFinance.confirm(request);
  }

  @GrpcMethod('OrderingService', 'ListAdminClaimQuotes')
  listAdminClaimQuotes(
    request: ListAdminClaimQuotesRequest,
  ): Promise<ListAdminClaimQuotesResponse> {
    return this.listAdminClaimQuotesUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'ListClaimQuotes')
  listClaimQuotes(
    request: ListClaimQuotesRequest,
  ): Promise<ListClaimQuotesResponse> {
    return this.listClaimQuotesUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'ListClaimPayments')
  listClaimPayments(
    request: ListClaimPaymentsRequest,
  ): Promise<ListClaimPaymentsResponse> {
    return this.listClaimPaymentsUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'AcceptServiceQuote')
  acceptServiceQuote(
    request: AcceptServiceQuoteRequest,
  ): Promise<AcceptServiceQuoteResponse> {
    return this.acceptServiceQuoteUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'CreateOrderPaymentLink')
  createOrderPaymentLink(
    request: CreateOrderPaymentLinkRequest,
  ): Promise<PaymentLinkResponse> {
    return this.createOrderPaymentLinkUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'ProcessPayosWebhook')
  processPayosWebhook(
    request: PayosWebhookRequest,
  ): Promise<PayosWebhookResponse> {
    return this.processPayosWebhookUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'ReconcilePaymentTransaction')
  reconcilePaymentTransaction(
    request: ReconcilePaymentTransactionRequest,
  ): Promise<PaymentTransactionDetail> {
    return this.reconcilePaymentTransactionUseCase.execute(request);
  }

  @GrpcMethod('OrderingService', 'CreateClaimPaymentLink')
  createClaimPaymentLink(
    request: CreateClaimPaymentLinkRequest,
  ): Promise<PaymentLinkResponse> {
    return this.createClaimPaymentLinkUseCase.execute(request);
  }
}

import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ORDER_DOCUMENT_SERVICE_NAME,
  PAYMENT_STAFF_SERVICE_NAME,
  type ManualRefundRequest,
  type OrderDocumentList,
  type OrderInvoice,
  type OrderPaymentRequest,
  type OrderRequest,
  type OrderStaffRequest,
  type PaginatedGrpcResult,
  type PaymentListRequest,
  type PaymentReceipt,
  type PaymentSummary,
  type PaymentSummaryRequest,
  type PayoutAccount,
  type PayoutFailedRequest,
  type PayoutPreview,
  type PayoutSendRequest,
  type RefundDestinations,
  type RefundOpenRequest,
  type StaffPayment,
  type StaffPaymentRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { DocumentUseCases } from '../application/document.use-cases';
import { PaymentListsUseCases } from '../application/payment-lists.use-cases';
import { RefundUseCases } from '../application/refund.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class RefundGrpcController {
  constructor(
    private readonly lists: PaymentListsUseCases,
    private readonly refunds: RefundUseCases,
    private readonly documents: DocumentUseCases,
  ) {}

  @GrpcMethod(PAYMENT_STAFF_SERVICE_NAME, 'ListPayments')
  listPayments(
    request: PaymentListRequest,
  ): Promise<PaginatedGrpcResult<StaffPayment>> {
    return this.lists.list(request);
  }

  @GrpcMethod(PAYMENT_STAFF_SERVICE_NAME, 'GetPaymentSummary')
  getPaymentSummary(request: PaymentSummaryRequest): Promise<PaymentSummary> {
    return this.lists.summary(request);
  }

  @GrpcMethod(PAYMENT_STAFF_SERVICE_NAME, 'GetRefundDestinations')
  getRefundDestinations(
    request: OrderStaffRequest,
  ): Promise<RefundDestinations> {
    return this.refunds.destinations(request);
  }

  @GrpcMethod(PAYMENT_STAFF_SERVICE_NAME, 'OpenRefund')
  openRefund(request: RefundOpenRequest): Promise<StaffPayment> {
    return this.refunds.open(request);
  }

  @GrpcMethod(PAYMENT_STAFF_SERVICE_NAME, 'PreviewPayout')
  previewPayout(request: StaffPaymentRequest): Promise<PayoutPreview> {
    return this.refunds.preview(request);
  }

  @GrpcMethod(PAYMENT_STAFF_SERVICE_NAME, 'SendPayout')
  sendPayout(request: PayoutSendRequest): Promise<StaffPayment> {
    return this.refunds.send(request);
  }

  @GrpcMethod(PAYMENT_STAFF_SERVICE_NAME, 'RefreshPayment')
  refreshPayment(request: StaffPaymentRequest): Promise<StaffPayment> {
    return this.refunds.refresh(request);
  }

  @GrpcMethod(PAYMENT_STAFF_SERVICE_NAME, 'ConfirmManualRefund')
  confirmManualRefund(request: ManualRefundRequest): Promise<StaffPayment> {
    return this.refunds.payByHand(request);
  }

  @GrpcMethod(PAYMENT_STAFF_SERVICE_NAME, 'MarkPayoutFailed')
  markPayoutFailed(request: PayoutFailedRequest): Promise<StaffPayment> {
    return this.refunds.markFailed(request);
  }

  @GrpcMethod(PAYMENT_STAFF_SERVICE_NAME, 'GetPayoutAccount')
  getPayoutAccount(): Promise<PayoutAccount> {
    return this.refunds.account();
  }

  @GrpcMethod(ORDER_DOCUMENT_SERVICE_NAME, 'GetPaymentReceipt')
  getPaymentReceipt(request: OrderPaymentRequest): Promise<PaymentReceipt> {
    return this.documents.receipt(request);
  }

  @GrpcMethod(ORDER_DOCUMENT_SERVICE_NAME, 'GetOrderInvoice')
  getOrderInvoice(request: OrderRequest): Promise<OrderInvoice> {
    return this.documents.invoice(request);
  }

  @GrpcMethod(ORDER_DOCUMENT_SERVICE_NAME, 'ListOrderDocuments')
  listOrderDocuments(request: OrderRequest): Promise<OrderDocumentList> {
    return this.documents.files(request);
  }

  @GrpcMethod(PAYMENT_STAFF_SERVICE_NAME, 'ListStaffOrderDocuments')
  listStaffOrderDocuments({
    orderId,
  }: OrderStaffRequest): Promise<OrderDocumentList> {
    return this.documents.filesForStaff(orderId);
  }
}

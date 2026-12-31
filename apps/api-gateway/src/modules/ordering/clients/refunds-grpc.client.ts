import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ASSET_REASONS,
  ORDER_DOCUMENT_SERVICE_NAME,
  ORDER_REASONS,
  ORDERING_PACKAGE,
  PAYMENT_STAFF_SERVICE_NAME,
  REFUND_REASONS,
  SETTING_REASONS,
  type ManualRefundRequest,
  type OrderDocumentServiceClient,
  type OrderDocumentList,
  type OrderInvoice,
  type OrderPaymentRequest,
  type OrderRequest,
  type OrderStaffRequest,
  type PaginatedGrpcResult,
  type PaymentListRequest,
  type PaymentReceipt,
  type PaymentStaffServiceClient,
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
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const REFUNDS_GRPC_CLIENT = 'REFUNDS_GRPC_CLIENT';

/** Who paid, the name of the account, the fee, the balance and then the payout, one after the other. */
const PAYOS_TIMEOUT_MS = 60_000;
/** A missing file is made and stored first. */
const FILES_TIMEOUT_MS = 20_000;

export function refundsGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: REFUNDS_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: ORDERING_PACKAGE,
    protoFile: 'ordering/v1/refund.proto',
    optional: true,
  });
}

@Injectable()
export class RefundsGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private payments!: PaymentStaffServiceClient;
  private documents!: OrderDocumentServiceClient;

  constructor(
    @Inject(REFUNDS_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        REFUND_REASONS.PAYOUT_UNAVAILABLE,
        ORDER_REASONS.PAYMENT_UNAVAILABLE,
        ASSET_REASONS.STORAGE_UNAVAILABLE,
        SETTING_REASONS.UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.payments = this.grpcClient.getService(PAYMENT_STAFF_SERVICE_NAME);
    this.documents = this.grpcClient.getService(ORDER_DOCUMENT_SERVICE_NAME);
  }

  listPayments(
    request: PaymentListRequest,
  ): Promise<PaginatedGrpcResult<StaffPayment>> {
    return this.unary((metadata) =>
      this.payments.listPayments(request, metadata),
    );
  }

  getPaymentSummary(request: PaymentSummaryRequest): Promise<PaymentSummary> {
    return this.unary((metadata) =>
      this.payments.getPaymentSummary(request, metadata),
    );
  }

  getRefundDestinations(
    request: OrderStaffRequest,
  ): Promise<RefundDestinations> {
    return this.unary(
      (metadata) => this.payments.getRefundDestinations(request, metadata),
      PAYOS_TIMEOUT_MS,
    );
  }

  openRefund(request: RefundOpenRequest): Promise<StaffPayment> {
    return this.unary((metadata) =>
      this.payments.openRefund(request, metadata),
    );
  }

  previewPayout(request: StaffPaymentRequest): Promise<PayoutPreview> {
    return this.unary(
      (metadata) => this.payments.previewPayout(request, metadata),
      PAYOS_TIMEOUT_MS,
    );
  }

  sendPayout(request: PayoutSendRequest): Promise<StaffPayment> {
    return this.unary(
      (metadata) => this.payments.sendPayout(request, metadata),
      PAYOS_TIMEOUT_MS,
    );
  }

  refreshPayment(request: StaffPaymentRequest): Promise<StaffPayment> {
    return this.unary(
      (metadata) => this.payments.refreshPayment(request, metadata),
      PAYOS_TIMEOUT_MS,
    );
  }

  confirmManualRefund(request: ManualRefundRequest): Promise<StaffPayment> {
    return this.unary(
      (metadata) => this.payments.confirmManualRefund(request, metadata),
      PAYOS_TIMEOUT_MS,
    );
  }

  markPayoutFailed(request: PayoutFailedRequest): Promise<StaffPayment> {
    return this.unary(
      (metadata) => this.payments.markPayoutFailed(request, metadata),
      PAYOS_TIMEOUT_MS,
    );
  }

  getPayoutAccount(): Promise<PayoutAccount> {
    return this.unary(
      (metadata) => this.payments.getPayoutAccount({}, metadata),
      PAYOS_TIMEOUT_MS,
    );
  }

  listStaffOrderDocuments(
    request: OrderStaffRequest,
  ): Promise<OrderDocumentList> {
    return this.unary(
      (metadata) => this.payments.listStaffOrderDocuments(request, metadata),
      FILES_TIMEOUT_MS,
    );
  }

  listOrderDocuments(request: OrderRequest): Promise<OrderDocumentList> {
    return this.unary(
      (metadata) => this.documents.listOrderDocuments(request, metadata),
      FILES_TIMEOUT_MS,
    );
  }

  getPaymentReceipt(request: OrderPaymentRequest): Promise<PaymentReceipt> {
    return this.unary((metadata) =>
      this.documents.getPaymentReceipt(request, metadata),
    );
  }

  getOrderInvoice(request: OrderRequest): Promise<OrderInvoice> {
    return this.unary((metadata) =>
      this.documents.getOrderInvoice(request, metadata),
    );
  }
}

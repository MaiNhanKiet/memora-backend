import {
  ORDER_CANCELLATION_REPOSITORY,
  OPERATIONS_CANCELLATION_CONTROL,
} from './application/order-cancellation.repository';
import { OrderCancellationUseCases } from './application/order-cancellation.use-cases';
import { PrismaOrderCancellationRepository } from './infrastructure/prisma-order-cancellation.repository';
import { GrpcOperationsCancellationControl } from './infrastructure/operations-cancellation-control.adapter';
import { Module } from '@nestjs/common';
import { PricingCoreModule } from '../../pricing/pricing-core/pricing-core.module';
import { OperationsGrpcModule } from '../../shared/operations-grpc/operations-grpc.module';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { ExperienceCustomerNotificationSender } from './infrastructure/experience-customer-notifier.adapter';
import { CustomerNotificationRelayWorker } from './infrastructure/customer-notification-relay.worker';
import { PrismaCustomerNotificationOutboxStore } from './infrastructure/prisma-customer-notification-outbox';
import { ORDER_HANDOVER_REPOSITORY } from './application/order-handover.repository';
import { PRODUCTION_AUTHORIZATION_REPOSITORY } from './application/production-authorization.repository';
import {
  OPERATIONS_PRODUCTION_PROOFS,
  ProductionAuthorizationUseCases,
} from './application/production-authorization.use-cases';
import { PrismaProductionAuthorizationRepository } from './infrastructure/prisma-production-authorization.repository';
import {
  OPERATIONS_ORDER_PROOFS,
  OrderHandoverUseCases,
} from './application/order-handover.use-cases';
import { GrpcOperationsOrderProofs } from './infrastructure/operations-order-proofs.adapter';
import { PrismaOrderHandoverRepository } from './infrastructure/prisma-order-handover.repository';
import { OPERATIONS_CLAIM_ACCESS } from './application/operations-claim-access.port';
import { GrpcOperationsClaimAccess } from './infrastructure/operations-claim-access.adapter';
import {
  AcceptServiceQuoteUseCase,
  ListAdminClaimQuotesUseCase,
  ListClaimPaymentsUseCase,
  ListClaimQuotesUseCase,
} from './application/claim-quote.use-cases';
import { ApplyRingItemReviewTransitionUseCase } from './application/apply-ring-item-review-transition.use-case';
import { CreateOrderUseCase } from './application/create-order.use-case';
import { CloseSupersededOrderPaymentsUseCase } from './application/close-superseded-order-payments.use-case';
import { OPERATIONS_PRIVACY_NOTICE } from './application/operations-privacy-notice.port';
import { GrpcOperationsPrivacyNotice } from './infrastructure/operations-privacy-notice.adapter';
import {
  ConfirmFinalQuoteUseCase,
  CreateFinalQuoteUseCase,
  PreviewFinalQuoteUseCase,
  PublishFinalQuoteUseCase,
  RejectFinalQuoteUseCase,
  UpdateFinalQuoteUseCase,
} from './application/final-quote.use-cases';
import { CancelOrderUseCase } from './application/order-lifecycle.use-cases';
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
} from './application/order-query.use-cases';
import {
  GetOrderFinalConfirmationsUseCase,
  GetOrderQuoteByIdUseCase,
  ListOrderQuotesUseCase,
} from './application/order-quote-query.use-cases';
import { ORDERING_REPOSITORY } from './application/ordering.repository';
import {
  CreateRefundRequestUseCase,
  GetOrderInvoiceUseCase,
  GetOrderPaymentByIdUseCase,
  GetPaymentReceiptUseCase,
  ListOrderPaymentsUseCase,
} from './application/payment-query-and-refund.use-cases';
import {
  CreateClaimPaymentLinkUseCase,
  CreateOrderPaymentLinkUseCase,
  ProcessPayosWebhookUseCase,
  ReconcilePaymentTransactionUseCase,
  REDELIVERY_PAYMENT_ACCESS,
} from './application/payos-payment.use-cases';
import { PAYOS_GATEWAY } from './application/payos.gateway';
import { CheckDeliveryPaymentCutoffUseCase } from './application/check-delivery-payment-cutoff.use-case';
import {
  GetRingItemDetailsUseCase,
  ListRingItemVersionsUseCase,
  UpdateCurrentRingItemVersionUseCase,
} from './application/ring-item.use-cases';
import { PayosProvider } from './infrastructure/payment/payos.provider';
import { PrismaOrderingRepository } from './infrastructure/prisma-ordering.repository';
import { OrderingGrpcController } from './presentation/ordering.grpc.controller';
import { CreateRingItemVersionFromCurrentUseCase } from './application/create-ring-item-version-from-current.use-case';
import { RING_ITEM_VERSION_REPOSITORY } from './application/ring-item-version.repository';
import { PrismaRingItemVersionRepository } from './infrastructure/prisma-ring-item-version.repository';
import {
  SALES_DOCUMENTS_REPOSITORY,
  SALES_DOCUMENT_RENDERER,
  SALES_DOCUMENT_STORAGE,
} from './application/sales-documents.repository';
import { SalesDocumentsUseCases } from './application/sales-documents.use-cases';
import { PrismaSalesDocumentsRepository } from './infrastructure/prisma-sales-documents.repository';
import { SalesDocumentPdfAdapter } from './infrastructure/sales-document-pdf.adapter';
import { SalesDocumentStorageAdapter } from './infrastructure/sales-document-storage.adapter';
import { SalesDocumentWorker } from './infrastructure/sales-document-worker';
import { ORDER_PAYMENT_ACTIONS_REPOSITORY } from './application/order-payment-actions.repository';
import { OrderPaymentActionsUseCases } from './application/order-payment-actions.use-cases';
import { OrderPaymentActionsWorker } from './infrastructure/order-payment-actions-worker';
import { PrismaOrderPaymentActionsRepository } from './infrastructure/prisma-order-payment-actions.repository';

import { STORE_CASH_PAYMENT_REPOSITORY } from './application/store-cash-payment.repository';
import {
  ConfirmRingItemDesignUseCase,
  DiscardRingItemDesignDraftUseCase,
  OpenRingItemDesignDraftUseCase,
} from './application/ring-item-design.use-cases';
import { RecordStoreCashPaymentUseCase } from './application/store-cash-payment.use-cases';
import { PrismaStoreCashPaymentRepository } from './infrastructure/prisma-store-cash-payment.repository';
import { CLAIM_FINANCE_REPOSITORY } from './application/claim-finance.repository';
import { ClaimFinanceUseCases } from './application/claim-finance.use-cases';
import { PrismaClaimFinanceRepository } from './infrastructure/prisma-claim-finance.repository';
import { AccountLookupVerifications } from './application/account-lookup-verifications';
import { PAYOUT_GATEWAY } from './application/payout.gateway';
import {
  ACCOUNT_NAME_LOOKUP,
  BANK_DIRECTORY,
} from './application/refund-destination.ports';
import { RefundDestinationsUseCases } from './application/refund-destinations.use-cases';
import { REFUND_PAYOUT_REPOSITORY } from './application/refund-payout.repository';
import { RefundPayoutUseCases } from './application/refund-payout.use-cases';
import { AccountNameLookupAdapter } from './infrastructure/payment/account-name-lookup.adapter';
import { PayosPayoutAdapter } from './infrastructure/payment/payos-payout.adapter';
import { VietqrBankDirectoryAdapter } from './infrastructure/payment/vietqr-bank-directory.adapter';
import { PrismaRefundPayoutRepository } from './infrastructure/prisma-refund-payout.repository';
import { RefundPayoutReconcileWorker } from './infrastructure/refund-payout-reconcile-worker';
import { RefundPayoutsGrpcController } from './presentation/refund-payouts.grpc.controller';

@Module({
  imports: [OperationsGrpcModule, ExperienceGrpcModule, PricingCoreModule],
  controllers: [OrderingGrpcController, RefundPayoutsGrpcController],
  providers: [
    // Plan commerce-notification-outbox: customer notices relayed to Experience from the outbox.
    ExperienceCustomerNotificationSender,
    PrismaCustomerNotificationOutboxStore,
    CustomerNotificationRelayWorker,
    ProductionAuthorizationUseCases,
    RecordStoreCashPaymentUseCase,
    {
      provide: STORE_CASH_PAYMENT_REPOSITORY,
      useClass: PrismaStoreCashPaymentRepository,
    },
    GrpcOperationsOrderProofs,
    {
      provide: REDELIVERY_PAYMENT_ACCESS,
      useExisting: GrpcOperationsOrderProofs,
    },
    {
      provide: PRODUCTION_AUTHORIZATION_REPOSITORY,
      useClass: PrismaProductionAuthorizationRepository,
    },
    {
      provide: OPERATIONS_PRODUCTION_PROOFS,
      useExisting: GrpcOperationsOrderProofs,
    },
    OrderHandoverUseCases,
    {
      provide: ORDER_HANDOVER_REPOSITORY,
      useClass: PrismaOrderHandoverRepository,
    },
    {
      provide: OPERATIONS_ORDER_PROOFS,
      useExisting: GrpcOperationsOrderProofs,
    },
    GrpcOperationsClaimAccess,
    {
      provide: OPERATIONS_CLAIM_ACCESS,
      useExisting: GrpcOperationsClaimAccess,
    },
    ApplyRingItemReviewTransitionUseCase,
    CreateRingItemVersionFromCurrentUseCase,
    OpenRingItemDesignDraftUseCase,
    DiscardRingItemDesignDraftUseCase,
    ConfirmRingItemDesignUseCase,
    {
      provide: RING_ITEM_VERSION_REPOSITORY,
      useClass: PrismaRingItemVersionRepository,
    },
    CreateOrderUseCase,
    {
      provide: OPERATIONS_PRIVACY_NOTICE,
      useClass: GrpcOperationsPrivacyNotice,
    },
    CloseSupersededOrderPaymentsUseCase,
    ListOrdersUseCase,
    ListGuestIdentityOrdersUseCase,
    GetOrderByIdUseCase,
    GetOrderTimelineUseCase,
    ListAdminOrdersUseCase,
    GetAdminOrderActionCountsUseCase,
    ListAdminOrderEventsUseCase,
    GetAdminOrderDetailsUseCase,
    GetOrderPersonalizationContextUseCase,
    GetRingItemDetailsUseCase,
    ListRingItemVersionsUseCase,
    UpdateCurrentRingItemVersionUseCase,
    CancelOrderUseCase,
    OrderCancellationUseCases,
    {
      provide: ORDER_CANCELLATION_REPOSITORY,
      useClass: PrismaOrderCancellationRepository,
    },
    {
      provide: OPERATIONS_CANCELLATION_CONTROL,
      useClass: GrpcOperationsCancellationControl,
    },
    ListOrderQuotesUseCase,
    GetOrderQuoteByIdUseCase,
    GetOrderFinalConfirmationsUseCase,
    CreateFinalQuoteUseCase,
    PreviewFinalQuoteUseCase,
    UpdateFinalQuoteUseCase,
    PublishFinalQuoteUseCase,
    ConfirmFinalQuoteUseCase,
    RejectFinalQuoteUseCase,
    ClaimFinanceUseCases,
    {
      provide: CLAIM_FINANCE_REPOSITORY,
      useClass: PrismaClaimFinanceRepository,
    },
    ListClaimQuotesUseCase,
    ListClaimPaymentsUseCase,
    ListAdminClaimQuotesUseCase,
    AcceptServiceQuoteUseCase,
    ListOrderPaymentsUseCase,
    GetOrderPaymentByIdUseCase,
    GetPaymentReceiptUseCase,
    GetOrderInvoiceUseCase,
    SalesDocumentsUseCases,
    SalesDocumentWorker,
    OrderPaymentActionsUseCases,
    OrderPaymentActionsWorker,
    {
      provide: ORDER_PAYMENT_ACTIONS_REPOSITORY,
      useClass: PrismaOrderPaymentActionsRepository,
    },
    {
      provide: SALES_DOCUMENTS_REPOSITORY,
      useClass: PrismaSalesDocumentsRepository,
    },
    { provide: SALES_DOCUMENT_RENDERER, useClass: SalesDocumentPdfAdapter },
    { provide: SALES_DOCUMENT_STORAGE, useClass: SalesDocumentStorageAdapter },
    CreateRefundRequestUseCase,
    CreateOrderPaymentLinkUseCase,
    ProcessPayosWebhookUseCase,
    ReconcilePaymentTransactionUseCase,
    CheckDeliveryPaymentCutoffUseCase,
    CreateClaimPaymentLinkUseCase,
    PayosProvider,
    { provide: PAYOS_GATEWAY, useExisting: PayosProvider },
    // C3 (WP10): refunds paid back through PayOS Payout.
    RefundDestinationsUseCases,
    RefundPayoutUseCases,
    AccountLookupVerifications,
    RefundPayoutReconcileWorker,
    { provide: PAYOUT_GATEWAY, useClass: PayosPayoutAdapter },
    { provide: BANK_DIRECTORY, useClass: VietqrBankDirectoryAdapter },
    { provide: ACCOUNT_NAME_LOOKUP, useClass: AccountNameLookupAdapter },
    {
      provide: REFUND_PAYOUT_REPOSITORY,
      useClass: PrismaRefundPayoutRepository,
    },
    { provide: ORDERING_REPOSITORY, useClass: PrismaOrderingRepository },
  ],
  exports: [ORDERING_REPOSITORY, PAYOS_GATEWAY, PayosProvider],
})
export class OrderingCoreModule {}

import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { IamGrpcPermissionResolver } from '../iam/authorization/iam-grpc-permission.resolver';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { CheckoutOrdersController } from './checkout-orders/controllers/checkout-orders.controller';
import { OrderMemoriesController } from './checkout-orders/controllers/order-memories.controller';
import {
  OrdersGrpcClient,
  ordersGrpcClientOptions,
} from './clients/orders-grpc.client';
import {
  RefundsGrpcClient,
  refundsGrpcClientOptions,
} from './clients/refunds-grpc.client';
import {
  ShortagesGrpcClient,
  shortagesGrpcClientOptions,
} from './clients/shortages-grpc.client';
import { OrderHandoverController } from './order-handover/controllers/order-handover.controller';
import { OrderPickupCodesController } from './order-handover/controllers/order-pickup-codes.controller';
import { AdminOrdersController } from './order-management/controllers/admin-orders.controller';
import { AdminPaymentsController } from './payments/controllers/admin-payments.controller';
import { AdminRefundsController } from './payments/controllers/admin-refunds.controller';
import { OrderPaymentsSseController } from './payments/controllers/order-payments-sse.controller';
import { OrderPaymentsController } from './payments/controllers/order-payments.controller';
import { PaymentsWebhookController } from './payments/controllers/payments-webhook.controller';
import { FoundDepositsService } from './payments/services/found-deposits.service';
import { PaymentEventsService } from './payments/services/payment-events.service';
import { AdminOrderDocumentsController } from './receipts-invoices/controllers/admin-order-documents.controller';
import { ReceiptsInvoicesController } from './receipts-invoices/controllers/receipts-invoices.controller';
import { OrderBuyers } from './shared/order-buyers';
import { AdminShortagesController } from './shortages/controllers/admin-shortages.controller';
import { OrderShortagesController } from './shortages/controllers/order-shortages.controller';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      ordersGrpcClientOptions(),
      refundsGrpcClientOptions(),
      shortagesGrpcClientOptions(),
    ]),
  ],
  controllers: [
    CheckoutOrdersController,
    OrderMemoriesController,
    AdminOrdersController,
    OrderPickupCodesController,
    OrderHandoverController,
    OrderShortagesController,
    AdminShortagesController,
    // Before the payments: `payments/:paymentId` would take `payments/stream`.
    OrderPaymentsSseController,
    OrderPaymentsController,
    AdminPaymentsController,
    AdminRefundsController,
    PaymentsWebhookController,
    ReceiptsInvoicesController,
    AdminOrderDocumentsController,
  ],
  providers: [
    OrdersGrpcClient,
    RefundsGrpcClient,
    ShortagesGrpcClient,
    OrderBuyers,
    PaymentEventsService,
    FoundDepositsService,
    IamGrpcPermissionResolver,
  ],
  exports: [PaymentEventsService],
})
export class OrderingModule {}

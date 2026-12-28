import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { domainGrpcClientOptions } from '../../common/grpc/domain-grpc';
import { IamGrpcPermissionResolver } from '../iam/authorization/iam-grpc-permission.resolver';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { CheckoutOrdersController } from './checkout-orders/controllers/checkout-orders.controller';
import {
  AdminClaimQuotesController,
  ClaimQuotesController,
} from './claims/controllers/claim-quotes.controller';
import {
  COMMERCE_ORDERING_GRPC_CLIENT,
  OrderingGrpcClient,
} from './clients/ordering-grpc.client';
import {
  OrdersGrpcClient,
  ordersGrpcClientOptions,
} from './clients/orders-grpc.client';
import {
  RefundsGrpcClient,
  refundsGrpcClientOptions,
} from './clients/refunds-grpc.client';
import { AdminOrdersController } from './order-management/controllers/admin-orders.controller';
import {
  AdminOrderCancellationsController,
  OrderCancellationsController,
} from './order-management/controllers/order-cancellations.controller';
import { AdminPaymentsController } from './payments/controllers/admin-payments.controller';
import { AdminRefundsController } from './payments/controllers/admin-refunds.controller';
import { OrderPaymentsSseController } from './payments/controllers/order-payments-sse.controller';
import { OrderPaymentsController } from './payments/controllers/order-payments.controller';
import { PaymentsWebhookController } from './payments/controllers/payments-webhook.controller';
import { FoundDepositsService } from './payments/services/found-deposits.service';
import { PaymentEventsService } from './payments/services/payment-events.service';
import { ReceiptsInvoicesController } from './receipts-invoices/controllers/receipts-invoices.controller';
import { OrderBuyers } from './shared/order-buyers';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      ordersGrpcClientOptions(),
      refundsGrpcClientOptions(),
      domainGrpcClientOptions({
        name: COMMERCE_ORDERING_GRPC_CLIENT,
        urlConfigKey: 'apiGateway.commerceGrpcUrl',
        protoPackage: 'memora.commerce.v1',
        protoFile: 'commerce/v1/ordering.proto',
        optional: true,
      }),
    ]),
  ],
  controllers: [
    CheckoutOrdersController,
    AdminOrdersController,
    OrderCancellationsController,
    AdminOrderCancellationsController,
    // Before the payments: `payments/:paymentId` would take `payments/stream`.
    OrderPaymentsSseController,
    OrderPaymentsController,
    AdminPaymentsController,
    AdminRefundsController,
    PaymentsWebhookController,
    ReceiptsInvoicesController,
    AdminClaimQuotesController,
    ClaimQuotesController,
  ],
  providers: [
    OrderingGrpcClient,
    OrdersGrpcClient,
    RefundsGrpcClient,
    OrderBuyers,
    PaymentEventsService,
    FoundDepositsService,
    IamGrpcPermissionResolver,
  ],
  exports: [OrderingGrpcClient, PaymentEventsService],
})
export class OrderingModule {}

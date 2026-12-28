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
  ShortagesGrpcClient,
  shortagesGrpcClientOptions,
} from './clients/shortages-grpc.client';
import { AdminOrdersController } from './order-management/controllers/admin-orders.controller';
import { OrderCancellationsController } from './order-management/controllers/order-cancellations.controller';
import { AdminPaymentsController } from './payments/controllers/admin-payments.controller';
import { OrderPaymentsSseController } from './payments/controllers/order-payments-sse.controller';
import { OrderPaymentsController } from './payments/controllers/order-payments.controller';
import { PaymentsWebhookController } from './payments/controllers/payments-webhook.controller';
import { FoundDepositsService } from './payments/services/found-deposits.service';
import { PaymentEventsService } from './payments/services/payment-events.service';
import { ReceiptsInvoicesController } from './receipts-invoices/controllers/receipts-invoices.controller';
import { OrderBuyers } from './shared/order-buyers';
import { AdminShortagesController } from './shortages/controllers/admin-shortages.controller';
import { OrderShortagesController } from './shortages/controllers/order-shortages.controller';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      ordersGrpcClientOptions(),
      shortagesGrpcClientOptions(),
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
    OrderShortagesController,
    AdminShortagesController,
    OrderCancellationsController,
    // Before the payments: `payments/:paymentId` would take `payments/stream`.
    OrderPaymentsSseController,
    OrderPaymentsController,
    AdminPaymentsController,
    PaymentsWebhookController,
    ReceiptsInvoicesController,
    AdminClaimQuotesController,
    ClaimQuotesController,
  ],
  providers: [
    OrderingGrpcClient,
    OrdersGrpcClient,
    ShortagesGrpcClient,
    OrderBuyers,
    PaymentEventsService,
    FoundDepositsService,
    IamGrpcPermissionResolver,
  ],
  exports: [OrderingGrpcClient, PaymentEventsService],
})
export class OrderingModule {}

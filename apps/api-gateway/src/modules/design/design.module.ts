import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { IamGrpcPermissionResolver } from '../iam/authorization/iam-grpc-permission.resolver';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { CartController } from './cart/controllers/cart.controller';
import {
  CartGrpcClient,
  designCartGrpcClientOptions,
} from './clients/cart-grpc.client';
import {
  DesignGrpcClient,
  designGrpcClientOptions,
} from './clients/design-grpc.client';
import {
  QuoteGrpcClient,
  quoteGrpcClientOptions,
} from './clients/quote-grpc.client';
import { DesignsController } from './designs/controllers/designs.controller';
import { AdminQuoteRequestsController } from './quotes/controllers/admin-quote-requests.controller';
import { QuotesController } from './quotes/controllers/quotes.controller';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      designCartGrpcClientOptions(),
      designGrpcClientOptions(),
      quoteGrpcClientOptions(),
    ]),
  ],
  controllers: [
    CartController,
    DesignsController,
    QuotesController,
    AdminQuoteRequestsController,
  ],
  providers: [
    CartGrpcClient,
    DesignGrpcClient,
    QuoteGrpcClient,
    IamGrpcPermissionResolver,
  ],
})
export class DesignModule {}

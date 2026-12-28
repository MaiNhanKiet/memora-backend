import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { IamGrpcPermissionResolver } from '../iam/authorization/iam-grpc-permission.resolver';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { BlanksController } from './blanks/controllers/blanks.controller';
import { CartController } from './cart/controllers/cart.controller';
import {
  BlankGrpcClient,
  blankGrpcClientOptions,
} from './clients/blank-grpc.client';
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
      blankGrpcClientOptions(),
      designCartGrpcClientOptions(),
      designGrpcClientOptions(),
      quoteGrpcClientOptions(),
    ]),
  ],
  controllers: [
    BlanksController,
    CartController,
    DesignsController,
    QuotesController,
    AdminQuoteRequestsController,
  ],
  providers: [
    BlankGrpcClient,
    CartGrpcClient,
    DesignGrpcClient,
    QuoteGrpcClient,
    IamGrpcPermissionResolver,
  ],
})
export class DesignModule {}

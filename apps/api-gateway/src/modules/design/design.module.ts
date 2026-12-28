import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { domainGrpcClientOptions } from '../../common/grpc/domain-grpc';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { CartController } from './cart/controllers/cart.controller';
import {
  CartGrpcClient,
  designCartGrpcClientOptions,
} from './clients/cart-grpc.client';
import {
  COMMERCE_CART_GRPC_CLIENT,
  DesignGrpcClient,
} from './clients/design-grpc.client';
import { DesignDraftController } from './drafts/controllers/design-draft.controller';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      designCartGrpcClientOptions(),
      domainGrpcClientOptions({
        name: COMMERCE_CART_GRPC_CLIENT,
        urlConfigKey: 'apiGateway.commerceGrpcUrl',
        protoPackage: 'memora.commerce.v1',
        protoFile: 'commerce/v1/cart.proto',
        optional: true,
      }),
    ]),
  ],
  controllers: [CartController, DesignDraftController],
  providers: [CartGrpcClient, DesignGrpcClient],
  exports: [DesignGrpcClient],
})
export class DesignModule {}

import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { domainGrpcClientOptions } from '../../common/grpc/domain-grpc';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { SharingModule } from '../platform/sharing/sharing.module';
import { CartController } from './cart/controllers/cart.controller';
import { DesignDraftController } from './drafts/controllers/design-draft.controller';
import {
  COMMERCE_CART_GRPC_CLIENT,
  DesignGrpcClient,
} from './clients/design-grpc.client';

@Module({
  imports: [
    IamClientsModule,
    SharingModule,
    ClientsModule.registerAsync([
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
  providers: [DesignGrpcClient],
  exports: [DesignGrpcClient],
})
export class DesignModule {}

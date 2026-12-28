import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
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
import { DesignsController } from './designs/controllers/designs.controller';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      designCartGrpcClientOptions(),
      designGrpcClientOptions(),
    ]),
  ],
  controllers: [CartController, DesignsController],
  providers: [CartGrpcClient, DesignGrpcClient],
})
export class DesignModule {}

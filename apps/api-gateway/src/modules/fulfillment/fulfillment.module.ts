import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { FULFILLMENT_PACKAGE } from '@app/contracts';
import { domainGrpcClientOptions } from '../../common/grpc/domain-grpc';
import { DeliveryGrpcClient } from './delivery/clients/delivery-grpc.client';
import { DeliveryController } from './delivery/controllers/delivery.controller';
import {
  PICKUP_HANDOVER_GRPC_CLIENT,
  PickupHandoverGrpcClient,
} from './handover/clients/pickup-handover-grpc.client';
import { PickupHandoverController } from './handover/controllers/pickup-handover.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([
      domainGrpcClientOptions({
        name: PICKUP_HANDOVER_GRPC_CLIENT,
        urlConfigKey: 'apiGateway.operationsGrpcUrl',
        protoPackage: FULFILLMENT_PACKAGE,
        protoFile: 'operations/v1/fulfillment.proto',
        optional: true,
      }),
    ]),
  ],
  controllers: [PickupHandoverController, DeliveryController],
  providers: [PickupHandoverGrpcClient, DeliveryGrpcClient],
})
export class FulfillmentModule {}

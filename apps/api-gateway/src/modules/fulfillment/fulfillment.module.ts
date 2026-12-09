import { Module } from '@nestjs/common';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { IamGrpcPermissionResolver } from '../iam/authorization/iam-grpc-permission.resolver';
import { PickupCustomerAccess } from './handover/services/pickup-customer-access.service';
import { ClientsModule } from '@nestjs/microservices';
import { FULFILLMENT_PACKAGE } from '@app/contracts';
import { domainGrpcClientOptions } from '../../common/grpc/domain-grpc';
import { DeliveryGrpcClient } from './clients/delivery-grpc.client';
import { DeliveryAreaGrpcClient } from './clients/delivery-area-grpc.client';
import { DeliveryAreasController } from './delivery-areas/controllers/delivery-areas.controller';
import { DeliveryController } from './delivery/controllers/delivery.controller';
import { DeliveryTripController } from './delivery/controllers/delivery-trip.controller';
import { DeliverySchedulingController } from './delivery/controllers/delivery-scheduling.controller';
import {
  PICKUP_HANDOVER_GRPC_CLIENT,
  PickupHandoverGrpcClient,
} from './clients/pickup-handover-grpc.client';
import { PickupAppointmentsController } from './appointments/controllers/pickup-appointments.controller';
import { PickupHandoverController } from './handover/controllers/pickup-handover.controller';
import { OperationalSettingsController } from './operational-settings/controllers/operational-settings.controller';

@Module({
  imports: [
    IamClientsModule,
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
  controllers: [
    PickupHandoverController,
    PickupAppointmentsController,
    DeliveryController,
    DeliveryTripController,
    DeliverySchedulingController,
    DeliveryAreasController,
    OperationalSettingsController,
  ],
  providers: [
    PickupHandoverGrpcClient,
    DeliveryGrpcClient,
    DeliveryAreaGrpcClient,
    IamGrpcPermissionResolver,
    PickupCustomerAccess,
  ],
  exports: [PickupHandoverGrpcClient],
})
export class FulfillmentModule {}

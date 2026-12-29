import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { IamGrpcPermissionResolver } from '../iam/authorization/iam-grpc-permission.resolver';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { OrderBuyers } from '../ordering/shared/order-buyers';
import {
  DeliveryAreaGrpcClient,
  deliveryAreaGrpcClientOptions,
} from './clients/delivery-area-grpc.client';
import {
  DeliveryBookingGrpcClient,
  deliveryBookingGrpcClientOptions,
} from './clients/delivery-booking-grpc.client';
import {
  ShipperSchedulesGrpcClient,
  shipperSchedulesGrpcClientOptions,
} from './clients/shipper-schedules-grpc.client';
import { DeliveryAreasController } from './delivery-areas/controllers/delivery-areas.controller';
import { DeliveryBookingController } from './delivery-booking/controllers/delivery-booking.controller';
import { ShipperSchedulesController } from './shipper-schedules/controllers/shipper-schedules.controller';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      deliveryAreaGrpcClientOptions(),
      deliveryBookingGrpcClientOptions(),
      shipperSchedulesGrpcClientOptions(),
    ]),
  ],
  controllers: [
    DeliveryAreasController,
    DeliveryBookingController,
    ShipperSchedulesController,
  ],
  providers: [
    DeliveryAreaGrpcClient,
    DeliveryBookingGrpcClient,
    ShipperSchedulesGrpcClient,
    OrderBuyers,
    IamGrpcPermissionResolver,
  ],
})
export class FulfillmentModule {}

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
import {
  StaffDeliveriesGrpcClient,
  staffDeliveriesGrpcClientOptions,
} from './clients/staff-deliveries-grpc.client';
import {
  TripPlanningGrpcClient,
  tripPlanningGrpcClientOptions,
} from './clients/trip-planning-grpc.client';
import { DeliveriesController } from './deliveries/controllers/deliveries.controller';
import { DeliveryAreasController } from './delivery-areas/controllers/delivery-areas.controller';
import { DeliveryBookingController } from './delivery-booking/controllers/delivery-booking.controller';
import { DeliveryTripsController } from './delivery-trips/controllers/delivery-trips.controller';
import { ShipperSchedulesController } from './shipper-schedules/controllers/shipper-schedules.controller';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      deliveryAreaGrpcClientOptions(),
      deliveryBookingGrpcClientOptions(),
      shipperSchedulesGrpcClientOptions(),
      staffDeliveriesGrpcClientOptions(),
      tripPlanningGrpcClientOptions(),
    ]),
  ],
  controllers: [
    DeliveriesController,
    DeliveryAreasController,
    DeliveryBookingController,
    DeliveryTripsController,
    ShipperSchedulesController,
  ],
  providers: [
    DeliveryAreaGrpcClient,
    DeliveryBookingGrpcClient,
    ShipperSchedulesGrpcClient,
    StaffDeliveriesGrpcClient,
    TripPlanningGrpcClient,
    OrderBuyers,
    IamGrpcPermissionResolver,
  ],
})
export class FulfillmentModule {}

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
  DeliveryRequestsGrpcClient,
  deliveryRequestsGrpcClientOptions,
} from './clients/delivery-requests-grpc.client';
import {
  HandoverCodeGrpcClient,
  handoverCodeGrpcClientOptions,
} from './clients/handover-code-grpc.client';
import {
  ShipperSchedulesGrpcClient,
  shipperSchedulesGrpcClientOptions,
} from './clients/shipper-schedules-grpc.client';
import {
  ShipperTripsGrpcClient,
  shipperTripsGrpcClientOptions,
} from './clients/shipper-trips-grpc.client';
import {
  StaffDeliveriesGrpcClient,
  staffDeliveriesGrpcClientOptions,
} from './clients/staff-deliveries-grpc.client';
import {
  TripPlanningGrpcClient,
  tripPlanningGrpcClientOptions,
} from './clients/trip-planning-grpc.client';
import { DeliveriesController } from './deliveries/controllers/deliveries.controller';
import { IntactReturnsController } from './deliveries/controllers/intact-returns.controller';
import { DeliveryAreasController } from './delivery-areas/controllers/delivery-areas.controller';
import { DeliveryBookingController } from './delivery-booking/controllers/delivery-booking.controller';
import { DeliveryRequestsController } from './delivery-requests/controllers/delivery-requests.controller';
import { OwnDeliveryRequestsController } from './delivery-requests/controllers/own-delivery-requests.controller';
import { DeliveryTripViewsController } from './delivery-trips/controllers/delivery-trip-views.controller';
import { DeliveryTripsController } from './delivery-trips/controllers/delivery-trips.controller';
import { HandoverCodeController } from './handover-code/controllers/handover-code.controller';
import { ShipperSchedulesController } from './shipper-schedules/controllers/shipper-schedules.controller';
import { ShipperTripsController } from './shipper-trips/controllers/shipper-trips.controller';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      deliveryAreaGrpcClientOptions(),
      deliveryBookingGrpcClientOptions(),
      deliveryRequestsGrpcClientOptions(),
      handoverCodeGrpcClientOptions(),
      shipperSchedulesGrpcClientOptions(),
      shipperTripsGrpcClientOptions(),
      staffDeliveriesGrpcClientOptions(),
      tripPlanningGrpcClientOptions(),
    ]),
  ],
  controllers: [
    DeliveriesController,
    DeliveryAreasController,
    DeliveryBookingController,
    DeliveryRequestsController,
    DeliveryTripViewsController,
    DeliveryTripsController,
    HandoverCodeController,
    IntactReturnsController,
    OwnDeliveryRequestsController,
    ShipperSchedulesController,
    ShipperTripsController,
  ],
  providers: [
    DeliveryAreaGrpcClient,
    DeliveryBookingGrpcClient,
    DeliveryRequestsGrpcClient,
    HandoverCodeGrpcClient,
    ShipperSchedulesGrpcClient,
    ShipperTripsGrpcClient,
    StaffDeliveriesGrpcClient,
    TripPlanningGrpcClient,
    OrderBuyers,
    IamGrpcPermissionResolver,
  ],
})
export class FulfillmentModule {}

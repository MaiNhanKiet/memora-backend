import { Module } from '@nestjs/common';
import { DeliveryAreasModule } from './delivery-areas/delivery-areas.module';
import { DeliveryBookingModule } from './delivery-booking/delivery-booking.module';
import { ShipperSchedulesModule } from './shipper-schedules/shipper-schedules.module';
import { StaffDeliveriesModule } from './staff-deliveries/staff-deliveries.module';
import { TripPlanningModule } from './trip-planning/trip-planning.module';

@Module({
  imports: [
    DeliveryAreasModule,
    DeliveryBookingModule,
    ShipperSchedulesModule,
    StaffDeliveriesModule,
    TripPlanningModule,
  ],
})
export class FulfillmentModule {}

import { Module } from '@nestjs/common';
import { DeliveryAreasModule } from './delivery-areas/delivery-areas.module';
import { DeliveryBookingModule } from './delivery-booking/delivery-booking.module';
import { ShipperSchedulesModule } from './shipper-schedules/shipper-schedules.module';

@Module({
  imports: [DeliveryAreasModule, DeliveryBookingModule, ShipperSchedulesModule],
})
export class FulfillmentModule {}

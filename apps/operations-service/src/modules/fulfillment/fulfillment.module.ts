import { Module } from '@nestjs/common';
import { HandoverModule } from './handover/handover.module';
import { DeliveryModule } from './delivery/delivery.module';
import { DeliveryAreasModule } from './delivery-areas/delivery-areas.module';

@Module({
  imports: [HandoverModule, DeliveryModule, DeliveryAreasModule],
  exports: [HandoverModule],
})
export class FulfillmentModule {}

import { Module } from '@nestjs/common';
import { HandoverModule } from './handover/handover.module';
import { DeliveryModule } from './delivery/delivery.module';

@Module({
  imports: [HandoverModule, DeliveryModule],
  exports: [HandoverModule],
})
export class FulfillmentModule {}

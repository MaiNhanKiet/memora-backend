import { Module } from '@nestjs/common';
import { HandoverModule } from './handover/handover.module';
import { DeliveryModule } from './delivery/delivery.module';
import { DeliveryAreasModule } from './delivery-areas/delivery-areas.module';
import { OperationalSettingsModule } from './operational-settings/operational-settings.module';
import { UnbookedDeliveriesModule } from './unbooked-deliveries/unbooked-deliveries.module';

@Module({
  imports: [
    HandoverModule,
    DeliveryModule,
    DeliveryAreasModule,
    OperationalSettingsModule,
    UnbookedDeliveriesModule,
  ],
  exports: [HandoverModule],
})
export class FulfillmentModule {}

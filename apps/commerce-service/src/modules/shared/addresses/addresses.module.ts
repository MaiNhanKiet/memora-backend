import { Module } from '@nestjs/common';
import { DeliveryCity } from './delivery-city';
import { Vietmap } from './vietmap';

@Module({
  providers: [Vietmap, DeliveryCity],
  exports: [Vietmap, DeliveryCity],
})
export class AddressesModule {}

import { Module } from '@nestjs/common';
import { EstimatesModule } from './estimates/estimates.module';
import { PriceListModule } from './price-list/price-list.module';

@Module({ imports: [PriceListModule, EstimatesModule] })
export class PricingModule {}

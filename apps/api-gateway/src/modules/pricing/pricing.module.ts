import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  commercePricingGrpcClientOptions,
  PricingGrpcClient,
} from './clients/pricing-grpc.client';
import { PricingEstimateController } from './estimates/controllers/pricing-estimate.controller';
import { AdminPriceItemController } from './price-items/controllers/admin-price-item.controller';

@Module({
  imports: [ClientsModule.registerAsync([commercePricingGrpcClientOptions()])],
  controllers: [PricingEstimateController, AdminPriceItemController],
  providers: [PricingGrpcClient],
})
export class PricingModule {}

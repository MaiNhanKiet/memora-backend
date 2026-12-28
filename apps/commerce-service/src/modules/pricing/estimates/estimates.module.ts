import { Module } from '@nestjs/common';
import { EstimatePriceUseCase } from './application/estimate-price.use-case';
import { RING_PRICE_SOURCE } from './application/ring-price-source.port';
import { PrismaRingPriceSource } from './infrastructure/prisma-ring-price-source';
import { EstimateGrpcController } from './presentation/estimate.grpc.controller';

/** The exact price of a Preset ring. Custom rings are quoted in Design. */
@Module({
  controllers: [EstimateGrpcController],
  providers: [
    EstimatePriceUseCase,
    { provide: RING_PRICE_SOURCE, useClass: PrismaRingPriceSource },
  ],
})
export class EstimatesModule {}

import { Module } from '@nestjs/common';
import { PRODUCTION_INSIGHTS_REPOSITORY } from './application/production-insights.repository';
import { ProductionInsightsUseCases } from './application/production-insights.use-cases';
import { PrismaProductionInsightsRepository } from './infrastructure/prisma-production-insights.repository';
import { ProductionInsightsGrpcController } from './presentation/production-insights.grpc.controller';

@Module({
  controllers: [ProductionInsightsGrpcController],
  providers: [
    ProductionInsightsUseCases,
    {
      provide: PRODUCTION_INSIGHTS_REPOSITORY,
      useClass: PrismaProductionInsightsRepository,
    },
  ],
})
export class ProductionInsightsModule {}

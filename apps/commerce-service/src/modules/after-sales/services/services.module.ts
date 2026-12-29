import { Module } from '@nestjs/common';
import { SERVICE_PRICES } from './application/service-prices.port';
import { ServicesUseCases } from './application/services.use-cases';
import { PrismaServicePrices } from './infrastructure/prisma-service-prices';
import { ServicePriceGrpcController } from './presentation/service-price.grpc.controller';

/** The price list of the after-sales services. */
@Module({
  controllers: [ServicePriceGrpcController],
  providers: [
    ServicesUseCases,
    { provide: SERVICE_PRICES, useClass: PrismaServicePrices },
  ],
})
export class ServicesModule {}

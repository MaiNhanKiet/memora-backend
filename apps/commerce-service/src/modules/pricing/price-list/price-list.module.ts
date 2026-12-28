import { Module } from '@nestjs/common';
import { PRICE_LIST_REPOSITORY } from './application/price-list.repository';
import { PriceListUseCases } from './application/price-list.use-cases';
import { PrismaPriceListRepository } from './infrastructure/prisma-price-list.repository';
import { PriceListGrpcController } from './presentation/price-list.grpc.controller';

/** `pricing.price_items` and `pricing.price_versions`. */
@Module({
  controllers: [PriceListGrpcController],
  providers: [
    PriceListUseCases,
    { provide: PRICE_LIST_REPOSITORY, useClass: PrismaPriceListRepository },
  ],
})
export class PriceListModule {}

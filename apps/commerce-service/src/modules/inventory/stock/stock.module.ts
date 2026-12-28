import { Module } from '@nestjs/common';
import { STOCK_REPOSITORY } from './application/stock.repository';
import { StockUseCases } from './application/stock.use-cases';
import { PrismaStockRepository } from './infrastructure/prisma-stock.repository';
import { StockGrpcController } from './presentation/stock.grpc.controller';

/** `inventory.stock_lots` and `inventory.stock_movements`. Holding and issuing stock come with Ordering. */
@Module({
  controllers: [StockGrpcController],
  providers: [
    StockUseCases,
    { provide: STOCK_REPOSITORY, useClass: PrismaStockRepository },
  ],
})
export class StockModule {}

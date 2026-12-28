import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { ShortageNotices } from '../../shared/stock-levels/shortage-notices';
import { STOCK_REPOSITORY } from './application/stock.repository';
import { StockUseCases } from './application/stock.use-cases';
import { PrismaStockRepository } from './infrastructure/prisma-stock.repository';
import { StockGrpcController } from './presentation/stock.grpc.controller';

/** `inventory.stock_lots` and `inventory.stock_movements`. Holding and issuing stock come with Ordering. */
@Module({
  imports: [ExperienceGrpcModule],
  controllers: [StockGrpcController],
  providers: [
    StockUseCases,
    ShortageNotices,
    { provide: STOCK_REPOSITORY, useClass: PrismaStockRepository },
  ],
})
export class StockModule {}

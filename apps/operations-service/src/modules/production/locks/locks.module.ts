import { Module } from '@nestjs/common';
import { PRODUCTION_LOCK_REPOSITORY } from './application/production-lock.repository';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import { LOCK_ORDER_CONFIRMATIONS } from './application/lock-order-confirmations.port';
import { CommerceLockOrderConfirmations } from './infrastructure/commerce-lock-order-confirmations.adapter';
import {
  ProductionLockUseCases,
  ReadProductionLockUseCase,
} from './application/production-lock.use-cases';
import { PrismaProductionLockRepository } from './infrastructure/prisma-production-lock.repository';
import { ProductionLockGrpcController } from './presentation/production-lock.grpc.controller';

@Module({
  imports: [CommerceGrpcModule],
  controllers: [ProductionLockGrpcController],
  providers: [
    ProductionLockUseCases,
    ReadProductionLockUseCase,
    {
      provide: LOCK_ORDER_CONFIRMATIONS,
      useClass: CommerceLockOrderConfirmations,
    },
    {
      provide: PRODUCTION_LOCK_REPOSITORY,
      useClass: PrismaProductionLockRepository,
    },
  ],
})
export class LocksModule {}

import { Module } from '@nestjs/common';
import { PRODUCTION_LOCK_REPOSITORY } from './application/production-lock.repository';
import { ProductionLockUseCases } from './application/production-lock.use-cases';
import { PrismaProductionLockRepository } from './infrastructure/prisma-production-lock.repository';
import { ProductionLockGrpcController } from './presentation/production-lock.grpc.controller';

@Module({
  controllers: [ProductionLockGrpcController],
  providers: [
    ProductionLockUseCases,
    {
      provide: PRODUCTION_LOCK_REPOSITORY,
      useClass: PrismaProductionLockRepository,
    },
  ],
})
export class LocksModule {}

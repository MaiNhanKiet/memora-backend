import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { ShortageNotices } from '../../shared/stock-levels/shortage-notices';
import { ALLOCATION_REPOSITORY } from './application/allocation.repository';
import { AllocationsUseCases } from './application/allocations.use-cases';
import { PrismaAllocationRepository } from './infrastructure/prisma-allocation.repository';
import { AllocationGrpcController } from './presentation/allocation.grpc.controller';

/** `inventory.stock_allocations` after they were made: broken, wrong or given back. */
@Module({
  imports: [ExperienceGrpcModule],
  controllers: [AllocationGrpcController],
  providers: [
    AllocationsUseCases,
    ShortageNotices,
    { provide: ALLOCATION_REPOSITORY, useClass: PrismaAllocationRepository },
  ],
})
export class AllocationsModule {}

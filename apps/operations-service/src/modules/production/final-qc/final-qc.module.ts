import { Module } from '@nestjs/common';
import { CommerceOrderMilestonesModule } from '../../../grpc/commerce-order-milestones.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { FINAL_QC_REPOSITORY } from './application/final-qc.repository';
import { FinalQcUseCases } from './application/final-qc.use-cases';
import { PrismaFinalQcRepository } from './infrastructure/prisma-final-qc.repository';
import { FinalQcGrpcController } from './presentation/final-qc.grpc.controller';

@Module({
  imports: [CommerceOrderMilestonesModule, WorkOrdersModule],
  controllers: [FinalQcGrpcController],
  providers: [
    FinalQcUseCases,
    { provide: FINAL_QC_REPOSITORY, useClass: PrismaFinalQcRepository },
  ],
  exports: [FinalQcUseCases],
})
export class FinalQcModule {}

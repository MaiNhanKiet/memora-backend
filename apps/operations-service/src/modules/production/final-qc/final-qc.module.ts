import { ObjectStorageModule } from '../../personalization/shared/object-storage/object-storage.module';
import { FinalQcEvidenceUseCase } from './application/final-qc-evidence.use-case';
import { Module } from '@nestjs/common';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import { PersonalizationModule } from '../../personalization/personalization.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { FINAL_QC_REPOSITORY } from './application/final-qc.repository';
import { FinalQcUseCases } from './application/final-qc.use-cases';
import { PrismaFinalQcRepository } from './infrastructure/prisma-final-qc.repository';
import { FinalQcGrpcController } from './presentation/final-qc.grpc.controller';

@Module({
  imports: [
    OrderMilestonesModule,
    WorkOrdersModule,
    ObjectStorageModule,
    // ENGRAVING_ASSET_PORT: signed URLs of the locked FP/SW artwork in the queue.
    PersonalizationModule,
  ],
  controllers: [FinalQcGrpcController],
  providers: [
    FinalQcUseCases,
    FinalQcEvidenceUseCase,
    { provide: FINAL_QC_REPOSITORY, useClass: PrismaFinalQcRepository },
  ],
  exports: [FinalQcUseCases],
})
export class FinalQcModule {}

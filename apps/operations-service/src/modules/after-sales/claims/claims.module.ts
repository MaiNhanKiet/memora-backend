import { Module } from '@nestjs/common';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import { WorkOrdersModule } from '../../production/work-orders/work-orders.module';
import { FulfillmentModule } from '../../fulfillment/fulfillment.module';
import { ObjectStorageModule } from '../../shared/object-storage/object-storage.module';
import { CLAIM_ACCESS_REPOSITORY } from './application/claim-access.repository';
import { ClaimAccessUseCase } from './application/claim-access.use-case';
import { ReturnReceiptUseCase } from './application/return-receipt.use-case';
import { PrismaClaimAccessRepository } from './infrastructure/prisma-claim-access.repository';
import { ClaimAccessGrpcController } from './presentation/claim-access.grpc.controller';
import { CLAIM_INTAKE_REPOSITORY } from './application/claim-intake.repository';
import { ClaimDecisionUseCase } from './application/claim-decision.use-case';
import { ClaimEligibilityUseCase } from './application/claim-eligibility.use-case';
import { ClaimIntakeUseCases } from './application/claim-intake.use-cases';
import { CLAIM_CUSTODY_REPOSITORY } from './application/claim-custody.repository';
import { ClaimCustodyUseCases } from './application/claim-custody.use-cases';
import { ClaimQcUseCase } from './application/claim-qc.use-case';
import { ClaimResolutionUseCases } from './application/claim-resolution.use-cases';
import { ClaimRepairUseCase } from './application/claim-repair.use-case';
import { PrismaClaimCustodyRepository } from './infrastructure/prisma-claim-custody.repository';
import { PrismaClaimIntakeRepository } from './infrastructure/prisma-claim-intake.repository';
import { ClaimsGrpcController } from './presentation/claims.grpc.controller';

import { ClaimEvidenceUseCase } from './application/claim-evidence.use-case';

import { ClaimExecutionContextModule } from './claim-execution-context.module';
import { ClaimResolutionGrpcController } from './presentation/claim-resolution.grpc.controller';
import { MaintenanceModule } from '../maintenance/maintenance.module';

@Module({
  imports: [
    OrderMilestonesModule,
    FulfillmentModule,
    ObjectStorageModule,
    MaintenanceModule,
    WorkOrdersModule,
    ClaimExecutionContextModule,
  ],
  controllers: [
    ClaimAccessGrpcController,
    ClaimsGrpcController,
    ClaimResolutionGrpcController,
  ],
  providers: [
    ClaimAccessUseCase,
    ReturnReceiptUseCase,
    ClaimIntakeUseCases,
    ClaimDecisionUseCase,
    ClaimEligibilityUseCase,
    ClaimEvidenceUseCase,
    ClaimResolutionUseCases,
    ClaimCustodyUseCases,
    ClaimRepairUseCase,
    ClaimQcUseCase,
    {
      provide: CLAIM_CUSTODY_REPOSITORY,
      useClass: PrismaClaimCustodyRepository,
    },
    {
      provide: CLAIM_ACCESS_REPOSITORY,
      useClass: PrismaClaimAccessRepository,
    },
    {
      provide: CLAIM_INTAKE_REPOSITORY,
      useClass: PrismaClaimIntakeRepository,
    },
  ],
})
export class ClaimsModule {}

import { Module } from '@nestjs/common';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import { FinalQcModule } from '../../production/final-qc/final-qc.module';
import { PICKUP_HANDOVER_REPOSITORY } from './application/pickup-handover.repository';
import { CLAIM_HANDBACK_REPOSITORY } from './application/claim-handback.repository';
import { ClaimHandbackUseCases } from './application/claim-handback.use-cases';
import { PrismaClaimHandbackRepository } from './infrastructure/prisma-claim-handback.repository';
import { PickupHandoverUseCases } from './application/pickup-handover.use-cases';
import { PrismaPickupHandoverRepository } from './infrastructure/prisma-pickup-handover.repository';
import { PickupHandoverGrpcController } from './presentation/pickup-handover.grpc.controller';
import { GetFullOrderHandoverUseCase } from './application/get-full-order-handover.use-case';
import { HANDOVER_PROOF_REPOSITORY } from './application/handover-proof.repository';
import { PrismaHandoverProofRepository } from './infrastructure/prisma-handover-proof.repository';
import { HandoverProofGrpcController } from './presentation/handover-proof.grpc.controller';

@Module({
  imports: [OrderMilestonesModule, FinalQcModule],
  controllers: [HandoverProofGrpcController, PickupHandoverGrpcController],
  providers: [
    PickupHandoverUseCases,
    ClaimHandbackUseCases,
    {
      provide: CLAIM_HANDBACK_REPOSITORY,
      useClass: PrismaClaimHandbackRepository,
    },
    {
      provide: PICKUP_HANDOVER_REPOSITORY,
      useClass: PrismaPickupHandoverRepository,
    },
    GetFullOrderHandoverUseCase,
    {
      provide: HANDOVER_PROOF_REPOSITORY,
      useClass: PrismaHandoverProofRepository,
    },
  ],
  exports: [GetFullOrderHandoverUseCase, ClaimHandbackUseCases],
})
export class HandoverModule {}

import { Module } from '@nestjs/common';
import { CommerceOrderMilestonesModule } from '../../../grpc/commerce-order-milestones.module';
import { FulfillmentModule } from '../../fulfillment/fulfillment.module';
import { CLAIM_ACCESS_REPOSITORY } from './application/claim-access.repository';
import { ClaimAccessUseCase } from './application/claim-access.use-case';
import { ReturnReceiptUseCase } from './application/return-receipt.use-case';
import { PrismaClaimAccessRepository } from './infrastructure/prisma-claim-access.repository';
import { ClaimAccessGrpcController } from './presentation/claim-access.grpc.controller';
import { CLAIM_INTAKE_REPOSITORY } from './application/claim-intake.repository';
import { ClaimIntakeUseCases } from './application/claim-intake.use-cases';
import { PrismaClaimIntakeRepository } from './infrastructure/prisma-claim-intake.repository';
import { ClaimsGrpcController } from './presentation/claims.grpc.controller';

@Module({
  imports: [CommerceOrderMilestonesModule, FulfillmentModule],
  controllers: [ClaimAccessGrpcController, ClaimsGrpcController],
  providers: [
    ClaimAccessUseCase,
    ReturnReceiptUseCase,
    ClaimIntakeUseCases,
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

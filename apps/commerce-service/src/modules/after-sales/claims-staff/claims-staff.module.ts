import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { ClaimsHandoverModule } from '../claims-handover/claims-handover.module';
import { ClaimsRepairsModule } from '../claims-repairs/claims-repairs.module';
import { ClaimsSharedModule } from '../claims-shared/claims-shared.module';
import { ClaimDecisionsUseCases } from './application/claim-decisions.use-cases';
import { CounterClaimUseCase } from './application/counter-claim.use-case';
import { StaffClaimsQueries } from './application/staff-claims.queries';
import { ClaimStaffGrpcController } from './presentation/claim-staff.grpc.controller';

/** After-sales claims for the store staff and the Manager. */
@Module({
  imports: [
    ClaimsSharedModule,
    ClaimsRepairsModule,
    ClaimsHandoverModule,
    ExperienceGrpcModule,
    IamGrpcModule,
  ],
  controllers: [ClaimStaffGrpcController],
  providers: [ClaimDecisionsUseCases, CounterClaimUseCase, StaffClaimsQueries],
})
export class ClaimsStaffModule {}

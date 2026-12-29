import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { ClaimsHandoverModule } from '../claims-handover/claims-handover.module';
import { ClaimsRepairsModule } from '../claims-repairs/claims-repairs.module';
import { ClaimsSharedModule } from '../claims-shared/claims-shared.module';
import { OwnClaimsQueries } from './application/own-claims.queries';
import { OwnClaimsUseCases } from './application/own-claims.use-cases';
import { ClaimGrpcController } from './presentation/claim.grpc.controller';

/** After-sales claims as their requester sees them. */
@Module({
  imports: [
    ClaimsSharedModule,
    ClaimsRepairsModule,
    ClaimsHandoverModule,
    ExperienceGrpcModule,
  ],
  controllers: [ClaimGrpcController],
  providers: [OwnClaimsQueries, OwnClaimsUseCases],
})
export class ClaimsCustomerModule {}

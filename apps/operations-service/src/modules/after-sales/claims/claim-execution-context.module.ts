import { Module } from '@nestjs/common';
import { CLAIM_RESOLUTION_REPOSITORY } from './application/claim-resolution.repository';
import { PrismaClaimResolutionRepository } from './infrastructure/prisma-claim-resolution.repository';

@Module({
  providers: [
    {
      provide: CLAIM_RESOLUTION_REPOSITORY,
      useClass: PrismaClaimResolutionRepository,
    },
  ],
  exports: [CLAIM_RESOLUTION_REPOSITORY],
})
export class ClaimExecutionContextModule {}

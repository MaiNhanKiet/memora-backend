import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { ClaimNotices } from './application/claim-notices';
import { ClaimPictures } from './application/claim-pictures';
import { ClaimSettings } from './application/claim-settings';
import { CLAIM_RINGS, CLAIM_STORE } from './application/claim-store.port';
import { ClaimViews } from './application/claim-views';
import { PrismaClaimRings } from './infrastructure/prisma-claim-rings';
import { PrismaClaimStore } from './infrastructure/prisma-claim.store';

/** What the steps of the customer, of the staff and of the timer share. */
@Module({
  imports: [ExperienceGrpcModule],
  providers: [
    ClaimNotices,
    ClaimPictures,
    ClaimSettings,
    ClaimViews,
    { provide: CLAIM_STORE, useClass: PrismaClaimStore },
    { provide: CLAIM_RINGS, useClass: PrismaClaimRings },
  ],
  exports: [
    CLAIM_RINGS,
    CLAIM_STORE,
    ClaimNotices,
    ClaimPictures,
    ClaimSettings,
    ClaimViews,
  ],
})
export class ClaimsSharedModule {}

import { Module } from '@nestjs/common';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { ClaimFeeNotices } from './application/claim-fee-notices';
import { ClaimFeeSettlement } from './application/claim-fee-settlement';
import { CLAIM_FEE_REPOSITORY } from './application/claim-fee.repository';
import { ClaimFeeUseCases } from './application/claim-fee.use-cases';
import { ExpireClaimFeesUseCase } from './application/expire-claim-fees.use-case';
import { ClaimFeeExpiryTimer } from './infrastructure/claim-fee-expiry.timer';
import { PrismaClaimFeeRepository } from './infrastructure/prisma-claim-fee.repository';

/** What a customer pays for a repair. It is on the order of the ring and never counts as its money. */
@Module({
  imports: [OrderingSharedModule],
  providers: [
    ClaimFeeUseCases,
    ClaimFeeSettlement,
    ClaimFeeNotices,
    ExpireClaimFeesUseCase,
    ClaimFeeExpiryTimer,
    { provide: CLAIM_FEE_REPOSITORY, useClass: PrismaClaimFeeRepository },
  ],
  exports: [ClaimFeeUseCases, ClaimFeeSettlement],
})
export class ClaimFeesModule {}

import { Global, Module } from '@nestjs/common';
import { CLAIM_FEES } from '../../shared/orders/claim-fees.port';
import { ClaimFeeUseCases } from './application/claim-fee.use-cases';
import { ClaimFeesModule } from './claim-fees.module';

/** Global: After-sales asks for the fee of a claim through the port, and does not know this domain. */
@Global()
@Module({
  imports: [ClaimFeesModule],
  providers: [{ provide: CLAIM_FEES, useExisting: ClaimFeeUseCases }],
  exports: [CLAIM_FEES],
})
export class OpenClaimFeesModule {}

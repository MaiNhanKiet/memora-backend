import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../../shared/sweep-timer';
import { ExpireClaimFeesUseCase } from '../application/expire-claim-fees.use-case';

@Injectable()
export class ClaimFeeExpiryTimer extends SweepTimer {
  constructor(private readonly fees: ExpireClaimFeesUseCase) {
    super();
  }

  protected sweep(now: Date): Promise<void> {
    return this.fees.run(now);
  }
}

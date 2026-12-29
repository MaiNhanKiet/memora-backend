import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../shared/infrastructure/sweep-timer';
import { ExpireBalancesUseCase } from '../application/expire-balances.use-case';

@Injectable()
export class BalanceExpiryTimer extends SweepTimer {
  constructor(private readonly expireBalances: ExpireBalancesUseCase) {
    super();
  }

  protected sweep(now: Date): Promise<void> {
    return this.expireBalances.run(now);
  }
}

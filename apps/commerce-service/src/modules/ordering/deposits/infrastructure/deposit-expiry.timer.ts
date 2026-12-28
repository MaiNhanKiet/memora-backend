import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../shared/infrastructure/sweep-timer';
import { ExpireDepositsUseCase } from '../application/expire-deposits.use-case';

@Injectable()
export class DepositExpiryTimer extends SweepTimer {
  constructor(private readonly expireDeposits: ExpireDepositsUseCase) {
    super();
  }

  protected sweep(now: Date): Promise<void> {
    return this.expireDeposits.run(now);
  }
}

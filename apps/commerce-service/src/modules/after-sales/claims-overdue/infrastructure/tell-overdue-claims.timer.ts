import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../../shared/sweep-timer';
import { TellOverdueClaimsUseCase } from '../application/tell-overdue-claims.use-case';

@Injectable()
export class TellOverdueClaimsTimer extends SweepTimer {
  constructor(private readonly claims: TellOverdueClaimsUseCase) {
    super();
  }

  protected sweep(): Promise<void> {
    return this.claims.run();
  }
}

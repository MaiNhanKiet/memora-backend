import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../../shared/sweep-timer';
import { ExpireRequestsUseCase } from '../application/expire-requests.use-case';

@Injectable()
export class ExpireRequestsTimer extends SweepTimer {
  constructor(private readonly requests: ExpireRequestsUseCase) {
    super();
  }

  protected sweep(): Promise<void> {
    return this.requests.run();
  }
}

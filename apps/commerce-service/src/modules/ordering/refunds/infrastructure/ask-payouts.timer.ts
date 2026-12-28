import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../shared/infrastructure/sweep-timer';
import { AskPayoutsUseCase } from '../application/ask-payouts.use-case';

@Injectable()
export class AskPayoutsTimer extends SweepTimer {
  constructor(private readonly askPayouts: AskPayoutsUseCase) {
    super();
  }

  protected sweep(now: Date): Promise<void> {
    return this.askPayouts.run(now);
  }
}

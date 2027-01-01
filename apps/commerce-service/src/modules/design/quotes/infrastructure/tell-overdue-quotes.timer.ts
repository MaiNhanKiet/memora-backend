import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../../shared/sweep-timer';
import { TellOverdueQuotesUseCase } from '../application/tell-overdue-quotes.use-case';

@Injectable()
export class TellOverdueQuotesTimer extends SweepTimer {
  /** The deadline is the end of a day. */
  protected readonly everyMs = 60 * 60_000;

  constructor(private readonly requests: TellOverdueQuotesUseCase) {
    super();
  }

  protected sweep(now: Date): Promise<void> {
    return this.requests.run(now);
  }
}

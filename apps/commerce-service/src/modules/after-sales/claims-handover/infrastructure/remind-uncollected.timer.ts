import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../../shared/sweep-timer';
import { RemindUncollectedUseCase } from '../application/remind-uncollected.use-case';

@Injectable()
export class RemindUncollectedTimer extends SweepTimer {
  /** A reminder counts days. */
  protected readonly everyMs = 60 * 60_000;

  constructor(private readonly reminders: RemindUncollectedUseCase) {
    super();
  }

  protected sweep(): Promise<void> {
    return this.reminders.run();
  }
}

import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../shared/infrastructure/sweep-timer';
import { PickupRemindersUseCase } from '../application/pickup-reminders.use-case';

@Injectable()
export class PickupReminderTimer extends SweepTimer {
  /** A reminder counts days. */
  protected readonly everyMs = 60 * 60_000;

  constructor(private readonly reminders: PickupRemindersUseCase) {
    super();
  }

  protected sweep(now: Date): Promise<void> {
    return this.reminders.run(now);
  }
}

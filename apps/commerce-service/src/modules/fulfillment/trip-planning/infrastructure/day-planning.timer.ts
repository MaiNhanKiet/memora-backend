import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../../shared/sweep-timer';
import { DayPlansUseCases } from '../application/day-plans.use-cases';

@Injectable()
export class DayPlanningTimer extends SweepTimer {
  protected readonly everyMs = 60_000;

  constructor(private readonly plans: DayPlansUseCases) {
    super();
  }

  protected sweep(): Promise<void> {
    return this.plans.sweep();
  }
}

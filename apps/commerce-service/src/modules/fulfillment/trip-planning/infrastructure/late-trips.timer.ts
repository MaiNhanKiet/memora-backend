import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../../shared/sweep-timer';
import { LateTripsUseCase } from '../application/late-trips.use-case';

@Injectable()
export class LateTripsTimer extends SweepTimer {
  protected readonly everyMs = 60_000;

  constructor(private readonly lateTrips: LateTripsUseCase) {
    super();
  }

  protected sweep(): Promise<void> {
    return this.lateTrips.run();
  }
}

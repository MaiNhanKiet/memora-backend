import { Inject, Injectable } from '@nestjs/common';
import { LATE_TRIPS, type LateTrips } from './late-trips.port';
import { TripNotices } from './trip-notices';

/** Tells the Manager of trips nobody published in time, and of those that are not closed. */
@Injectable()
export class LateTripsUseCase {
  constructor(
    @Inject(LATE_TRIPS) private readonly trips: LateTrips,
    private readonly notices: TripNotices,
  ) {}

  /** Safe at any time and in several processes at once. */
  async run(clock = () => new Date()): Promise<void> {
    for (const trip of await this.trips.takeUntold(clock)) {
      this.notices.late(trip);
    }
  }
}

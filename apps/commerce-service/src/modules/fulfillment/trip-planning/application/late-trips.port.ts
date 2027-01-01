import type { LateCause } from '../domain/late-trip';

export const LATE_TRIPS = Symbol('LATE_TRIPS');

export interface LateTrip {
  readonly tripId: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly cause: LateCause;
}

export interface LateTrips {
  /** Those the Manager has not heard of, each cause once for a trip. They count as told now. */
  takeUntold(clock: () => Date): Promise<LateTrip[]>;
}

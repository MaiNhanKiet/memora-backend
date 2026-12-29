import type { TripCandidate } from '@app/contracts';
import type {
  StoredDay,
  StoredTrip,
  TripWithStops,
} from '../domain/stored-trip';

export const TRIP_READER = Symbol('TRIP_READER');

export interface TripReader {
  day(date: string): Promise<StoredDay>;
  trip(tripId: string): Promise<TripWithStops | undefined>;
  /** Of these shippers, by name: who works in the shift of the trip and has no trip in it. */
  candidates(
    trip: StoredTrip,
    shipperUserIds: readonly string[],
  ): Promise<TripCandidate[]>;
}

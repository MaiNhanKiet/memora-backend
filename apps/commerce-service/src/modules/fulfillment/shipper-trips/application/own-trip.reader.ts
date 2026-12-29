import type { ShipperTripScope } from '@app/contracts';
import type { OwnTrip, OwnTripWithStops } from '../domain/own-trip';

export const OWN_TRIP_READER = Symbol('OWN_TRIP_READER');

/** The trips of one shipper, from PUBLISHED on. */
export interface OwnTripReader {
  list(
    shipperUserId: string,
    scope: ShipperTripScope,
    now: Date,
  ): Promise<OwnTrip[]>;
  /** Nothing for a trip of somebody else. */
  trip(
    tripId: string,
    shipperUserId: string,
  ): Promise<OwnTripWithStops | undefined>;
}

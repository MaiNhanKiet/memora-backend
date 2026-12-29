import type { TripShift } from '@app/contracts';
import type { KnownRoads } from '../../../shared/roads/driving-times';
import type { RoadPoint } from '../../../shared/roads/road-point';

export const TRIP_REPOSITORY = Symbol('TRIP_REPOSITORY');

/** Who drives when. */
export interface TripDuty {
  readonly tripId: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly shift: TripShift;
  readonly shipperUserId: string;
}

export interface ToldTime {
  readonly deliveryId: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
  readonly arrivesAt: Date;
  readonly kind: 'FIRST' | 'MOVED';
}

interface TripChange {
  readonly tripId: string;
  readonly actorUserId: string;
  readonly clock: () => Date;
}

/** Each in one transaction with the plan locked. A `Refusal` with a code of TRIP_REASONS changes nothing. */
export interface TripRepository {
  /** Where the trip would go with these stops, and the trips that give some of them away. */
  pointsWith(
    tripId: string,
    deliveryIds: readonly string[],
  ): Promise<(readonly RoadPoint[])[]>;
  /** False: a way is needed that `roads` does not know, because the trips changed meanwhile. */
  setStops(
    input: TripChange & {
      readonly deliveryIds: readonly string[];
      readonly stopMinutes: number;
      readonly roads: KnownRoads;
    },
  ): Promise<boolean>;
  /** Undefined: it was published before. */
  publish(
    input: TripChange & {
      readonly shipperUserIds: readonly string[];
      /** `HH:mm`, until then a customer can ask for a delivery on the same day. */
      readonly sameDayCutoffTime: string;
    },
  ): Promise<
    { readonly duty: TripDuty; readonly told: readonly ToldTime[] } | undefined
  >;
  /** Undefined: it is the trip of this shipper already, or it is still a DRAFT, so nobody has to know. */
  reassign(
    input: TripChange & {
      readonly shipperUserId: string;
      readonly reason: string;
    },
  ): Promise<
    { readonly before: TripDuty; readonly after: TripDuty } | undefined
  >;
  /** Undefined: it was cancelled before, or it was still a DRAFT, so nobody has to know. */
  cancel(
    input: TripChange & { readonly reason: string },
  ): Promise<TripDuty | undefined>;
}

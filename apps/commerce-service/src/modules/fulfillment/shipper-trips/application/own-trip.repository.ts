import type { DeliveredOrder } from '../../../shared/deliveries/delivery-notices';
import type { Arrival, ToldTime } from '../../shared/domain/told-times';

export const OWN_TRIP_REPOSITORY = Symbol('OWN_TRIP_REPOSITORY');

interface OwnStopChange {
  readonly deliveryId: string;
  readonly shipperUserId: string;
  readonly clock: () => Date;
}

/** Each in one transaction with the plan locked. A `Refusal` changes nothing. */
export interface OwnTripRepository {
  /** Undefined: it was started before with the same parcels. `told`: who comes later than they heard. */
  start(input: {
    readonly tripId: string;
    readonly shipperUserId: string;
    /** Of the parcels the shipper has. */
    readonly orderIds: readonly string[];
    readonly clock: () => Date;
  }): Promise<
    | { readonly left: readonly Arrival[]; readonly told: readonly ToldTime[] }
    | undefined
  >;
  /** `isNew` is false when the shipper said the same before. */
  reportIssue(input: OwnStopChange & { readonly note: string }): Promise<{
    readonly tripId: string;
    /** `YYYY-MM-DD` */
    readonly tripDate: string;
    readonly order: DeliveredOrder;
    readonly isNew: boolean;
  }>;
  /** `soon` is absent when the customer heard it before. */
  announce(input: OwnStopChange & { readonly minutes: number }): Promise<{
    readonly tripId: string;
    readonly soon?: Arrival;
  }>;
}

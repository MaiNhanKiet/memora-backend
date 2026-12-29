import type { KnownRoads } from '../../../shared/roads/driving-times';
import type { DayStop } from '../../shared/domain/plan-day';
import type { WorkSchedules } from '../../shared/domain/work-schedule';
import type {
  DeliveryChoice,
  DeliveryRules,
  OrderToDeliver,
  StoredDelivery,
} from '../domain/delivery-choice';

export const DELIVERY_BOOKING_REPOSITORY = Symbol(
  'DELIVERY_BOOKING_REPOSITORY',
);

export interface DayStops {
  readonly date: string;
  readonly stops: readonly DayStop[];
}

export interface DeliveryBookingRepository {
  /** Nothing for an order of somebody else. */
  find(
    orderId: string,
    customerId: string,
  ): Promise<OrderToDeliver | undefined>;
  /** The stops of the other orders on each of these days. */
  stopsOn(dates: readonly string[], exceptOrderId: string): Promise<DayStops[]>;
  /** Who works from this day on. */
  schedules(
    shipperUserIds: readonly string[],
    from: string,
  ): Promise<WorkSchedules>;
  /**
   * Looks at everything once more with the order and the plan locked, and saves the choice. Nothing: a
   * way is needed that `roads` does not know, because the day or the address changed meanwhile.
   */
  choose(input: {
    readonly orderId: string;
    readonly customerId: string;
    readonly choice: DeliveryChoice;
    readonly rules: DeliveryRules;
    readonly shipperUserIds: readonly string[];
    readonly roads: KnownRoads;
    /** Asked when the locks are there: waiting for them can pass a cutoff. */
    readonly clock: () => Date;
  }): Promise<
    { readonly delivery: StoredDelivery; readonly isNew: boolean } | undefined
  >;
}

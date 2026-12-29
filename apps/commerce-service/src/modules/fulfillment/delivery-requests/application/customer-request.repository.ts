import type { DeliveryRequest, DeliveryRequestType } from '@app/contracts';
import type { DeliveredOrder } from '../../../shared/deliveries/delivery-notices';
import type { SameDayRules } from '../../../shared/deliveries/same-day';
import type { BookedDay } from '../../../shared/deliveries/settle-hold';
import type { OpenBalance } from '../../../shared/orders/open-balances.port';
import type { KnownRoads } from '../../../shared/roads/driving-times';
import type { RoadPoint } from '../../../shared/roads/road-point';
import type { DeliveryRules } from '../../delivery-booking/domain/delivery-choice';
import type { AskedAddress } from './request-input';

export const CUSTOMER_REQUEST_REPOSITORY = Symbol(
  'CUSTOMER_REQUEST_REPOSITORY',
);

export interface OwnRequest {
  readonly orderId: string;
  readonly requestId: string;
  readonly customerId: string;
  readonly clock: () => Date;
}

/** What the customer agrees to, as far as others are asked about it. */
export interface OfferedDay {
  /** Where to go on that day, the place of the order is the first. */
  readonly points: readonly RoadPoint[];
  /** It can be paid right now, with an amount that may change. */
  readonly openBalance?: OpenBalance;
}

export interface AcceptedDay {
  readonly request: DeliveryRequest;
  readonly order: DeliveredOrder;
  /** Nothing is left to pay. Only the first time. */
  readonly booked?: BookedDay;
  /** The day cannot be kept any more, so the request is over. A code of DELIVERY_REASONS. */
  readonly refusal?: string;
}

/** Every step is a transaction with the order locked. Nobody else finds the order. */
export interface CustomerRequestRepository {
  isOwn(orderId: string, customerId: string): Promise<boolean>;
  /** The same type again: the open one. */
  create(input: {
    readonly orderId: string;
    readonly customerId: string;
    readonly requestType: DeliveryRequestType;
    readonly customerNote?: string;
    readonly address?: AskedAddress;
    readonly rules: DeliveryRules;
    readonly sameDayRules: SameDayRules;
    /** Active ones. */
    readonly shipperUserIds: readonly string[];
    readonly clock: () => Date;
  }): Promise<{
    readonly request: DeliveryRequest;
    readonly order: DeliveredOrder;
    readonly isNew: boolean;
  }>;
  withdraw(input: OwnRequest): Promise<DeliveryRequest>;
  decline(input: OwnRequest): Promise<DeliveryRequest>;
  /** Undefined: there is nothing to agree to, `accept` says why. */
  offer(input: Omit<OwnRequest, 'clock'>): Promise<OfferedDay | undefined>;
  /**
   * The address, the fee and the day at once. Undefined: a QR is open, or a way is needed that `roads`
   * does not know, because something changed meanwhile.
   */
  accept(
    input: OwnRequest & {
      readonly rules: DeliveryRules;
      readonly shipperUserIds: readonly string[];
      readonly roads: KnownRoads;
    },
  ): Promise<AcceptedDay | undefined>;
}

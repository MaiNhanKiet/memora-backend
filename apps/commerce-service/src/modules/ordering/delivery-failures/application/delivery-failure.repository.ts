import type { DeliveryFailureAction, FaultParty } from '@app/contracts';
import type { RingsBack } from '../../../shared/deliveries/rebook-notice';
import type { ShortOrder } from '../../../shared/stock-levels/write-shortages';

export const DELIVERY_FAILURE_REPOSITORY = Symbol(
  'DELIVERY_FAILURE_REPOSITORY',
);

export interface DeliveryFailureDecision {
  readonly orderId: string;
  readonly action: DeliveryFailureAction;
  readonly faultParty: FaultParty;
  readonly note: string;
  /** REWORK: the rings to work on. Not needed when the order has one, or when the parcel is lost: all. */
  readonly ringItemIds: readonly string[];
  /** `delivery_max_customer_failures` of the settings. */
  readonly maxFailures: number;
  readonly actorUserId: string;
  readonly now: Date;
}

export interface Resolved {
  /** A code of ORDER_REASONS; nothing changed. */
  readonly refused?: string;
  /** REDELIVER: the customer has to be told. */
  readonly ringsBack?: RingsBack;
  /** REWORK of a lost parcel: its rings are made of new parts. */
  readonly remade?: {
    readonly deliveryId: string;
    readonly orderCode: string;
    readonly customerId: string;
    readonly shortOrders: readonly ShortOrder[];
  };
}

export interface DeliveryFailureRepository {
  /** The second time nothing changes and nobody has to be told. */
  resolve(decision: DeliveryFailureDecision): Promise<Resolved>;
}

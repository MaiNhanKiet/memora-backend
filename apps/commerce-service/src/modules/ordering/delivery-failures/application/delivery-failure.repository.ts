import type { DeliveryFailureAction, FaultParty } from '@app/contracts';
import type { RingsBack } from '../../../shared/deliveries/rebook-notice';

export const DELIVERY_FAILURE_REPOSITORY = Symbol(
  'DELIVERY_FAILURE_REPOSITORY',
);

export interface DeliveryFailureDecision {
  readonly orderId: string;
  readonly action: DeliveryFailureAction;
  readonly faultParty: FaultParty;
  readonly note: string;
  /** REWORK: the rings to work on. Not needed when the order has one. */
  readonly ringItemIds: readonly string[];
  /** `delivery_max_customer_failures` of the settings. */
  readonly maxFailures: number;
  readonly actorUserId: string;
  readonly now: Date;
}

export interface DeliveryFailureRepository {
  /**
   * `refused`: a code of ORDER_REASONS. `ringsBack`: the customer has to be told, not with REWORK. Nothing
   * the second time.
   */
  resolve(
    decision: DeliveryFailureDecision,
  ): Promise<{ readonly refused?: string; readonly ringsBack?: RingsBack }>;
}

import type {
  FulfillmentChoice,
  Recipient,
} from '../../shared/application/fulfillment-choice';

export const FULFILLMENT_REPOSITORY = Symbol('FULFILLMENT_REPOSITORY');

export interface FulfillmentChange {
  readonly orderId: string;
  readonly choice: FulfillmentChoice;
  readonly recipient: Recipient;
  /** Of another method or another point. Without it the way was the same when it was read. */
  readonly feeVnd?: bigint;
  readonly actorUserId: string;
  readonly now: Date;
}

export interface FulfillmentRepository {
  /**
   * With the old values in the audit log. Another method or point ends the day that is held (FUL-14).
   * The code of a refusal, or nothing. BALANCE_CHANGED: read the order again.
   */
  change(change: FulfillmentChange): Promise<string | undefined>;
}

import type {
  FulfillmentChoice,
  Recipient,
} from '../../shared/application/fulfillment-choice';

export const FULFILLMENT_REPOSITORY = Symbol('FULFILLMENT_REPOSITORY');

export interface FulfillmentChange {
  readonly orderId: string;
  readonly choice: FulfillmentChoice;
  readonly recipient: Recipient;
  readonly feeVnd: bigint;
  readonly actorUserId: string;
  readonly now: Date;
}

export interface FulfillmentRepository {
  /** With the old values in the audit log. The code of a refusal, or nothing. */
  change(change: FulfillmentChange): Promise<string | undefined>;
}

import type { NoticedOrder } from '../../shared/application/received-money';

export const HANDOVER_REPOSITORY = Symbol('HANDOVER_REPOSITORY');

/** An order whose rings nobody fetched yet. */
export interface WaitingOrder {
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
  /** Since the rings are in the store: made, or back from a delivery that failed. */
  readonly since: Date;
  /** It is fetched in the store. Otherwise the customer has to pick a day. */
  readonly isCollected: boolean;
}

export interface HandoverRepository {
  /**
   * The order is over and its warranty starts. Nothing the second time. `refused`: a code of
   * ORDER_REASONS; `remainingVnd` with NOT_PAID.
   */
  handOver(input: {
    readonly orderId: string;
    readonly recipientName: string;
    readonly note?: string;
    /** `warranty_months` of the settings. */
    readonly warrantyMonths: number;
    readonly actorUserId: string;
    readonly now: Date;
  }): Promise<
    | { readonly order: NoticedOrder; readonly warrantyUntil: Date }
    | { readonly refused: string; readonly remainingVnd?: bigint }
    | undefined
  >;
  /** By id, after `afterId`. */
  listWaiting(input: {
    readonly inStoreBy: Date;
    /** `delivery_max_customer_failures` of the settings. */
    readonly maxFailures: number;
    readonly limit: number;
    readonly afterId?: string;
  }): Promise<WaitingOrder[]>;
}

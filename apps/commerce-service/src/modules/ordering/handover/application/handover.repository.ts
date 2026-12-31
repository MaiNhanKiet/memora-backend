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
  /** Still to pay. 0 or less: nothing. */
  readonly remainingVnd: bigint;
}

export interface HandoverRepository {
  /**
   * The order is over and its warranty starts. Nothing the second time. `refused`: a code of
   * ORDER_REASONS; `remainingVnd` with NOT_PAID. `feeBackVnd`: the fee of a delivery the store failed, or
   * took back. The order does not cost it any more, and a refund waits for a Manager to send it.
   */
  handOver(input: {
    readonly orderId: string;
    readonly recipientName: string;
    /** They showed the pickup code. Otherwise the staff checked who they are. */
    readonly isCodeTaken: boolean;
    readonly note?: string;
    /** `warranty_months` of the settings. */
    readonly warrantyMonths: number;
    readonly actorUserId: string;
    readonly now: Date;
  }): Promise<
    | {
        readonly order: NoticedOrder;
        readonly warrantyUntil: Date;
        readonly feeBackVnd?: bigint;
      }
    | { readonly refused: string; readonly remainingVnd?: bigint }
    | undefined
  >;
  /**
   * The customer did not take these rings: a Jeweler works on them again. The second time nothing changes.
   * `refused`: a code of ORDER_REASONS; BALANCE_CHANGED: a QR of the balance is open and has to be closed first.
   */
  refuse(input: {
    readonly orderId: string;
    readonly reason: string;
    /** Not needed when the order has one. */
    readonly ringItemIds: readonly string[];
    readonly actorUserId: string;
    readonly now: Date;
  }): Promise<{ readonly refused: string } | undefined>;
  /** By id, after `afterId`. */
  listWaiting(input: {
    readonly inStoreBy: Date;
    /** `delivery_max_customer_failures` of the settings. */
    readonly maxFailures: number;
    readonly limit: number;
    readonly afterId?: string;
  }): Promise<WaitingOrder[]>;
}

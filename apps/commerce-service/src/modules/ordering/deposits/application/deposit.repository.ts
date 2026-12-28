import type { ErrorReason } from '@app/common';
import type { ShortOrder } from '../../../shared/stock-levels/write-shortages';

export const DEPOSIT_REPOSITORY = Symbol('DEPOSIT_REPOSITORY');

/** What the notices say about an order. */
export interface NoticedOrder {
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
  readonly isGuest: boolean;
}

/** Money PayOS says it received. */
export interface ReceivedMoney {
  readonly requestCode: string;
  readonly amountVnd: bigint;
  readonly transactionCode?: string;
  readonly paidAt?: Date;
}

export type Receipt =
  /** The deposit is paid, the order goes on. */
  | {
      readonly kind: 'APPLIED';
      readonly paymentId: string;
      readonly order: NoticedOrder;
      readonly remainingVnd: bigint;
      /** What the customer still has to do for the engravings. */
      readonly engravingTask?: 'FINGERPRINT' | 'CONFIRM';
      /** This one, or one that waits longer and lost a stone to it. */
      readonly shortOrders: readonly ShortOrder[];
    }
  /** Known already. */
  | { readonly kind: 'REPEATED' }
  /** The order was cancelled before: the money has to go back. */
  | { readonly kind: 'LATE'; readonly order: NoticedOrder }
  /** Not the amount of the deposit: nothing succeeds. */
  | { readonly kind: 'OTHER_AMOUNT'; readonly order: NoticedOrder }
  /** No deposit has this code. */
  | { readonly kind: 'UNKNOWN' };

export interface CancelledOrder {
  readonly order: NoticedOrder;
  /** Files nothing points at any more. */
  readonly artworkAssetIds: readonly string[];
}

export interface ExpiredDeposit {
  readonly paymentId: string;
  readonly orderId: string;
  readonly requestCode: string;
}

export interface DepositRepository {
  /** In one transaction with everything that follows from it. */
  receive(money: ReceivedMoney, now: Date): Promise<Receipt>;
  /**
   * The order is over and its rings are in the cart again. Undefined, with nothing changed, when the
   * deposit is not open any more. With `received` the order waits for the refund of that money.
   */
  cancelUnpaid(input: {
    readonly orderId: string;
    readonly reason: string;
    /** Absent: the time is over. */
    readonly actorUserId?: string;
    /** Money of another amount than the deposit, which could not keep the order alive. */
    readonly received?: Omit<ReceivedMoney, 'requestCode'>;
    readonly now: Date;
  }): Promise<CancelledOrder | undefined>;
  /** Open deposits past their time, the oldest first. */
  listExpired(now: Date, limit: number): Promise<ExpiredDeposit[]>;
  /** What the rings of an order need and the stock does not have now. */
  shortages(orderId: string): Promise<ErrorReason[]>;
  /** PayOS closed the link of an open deposit: the next one needs another code. */
  renewRequestCode(
    paymentId: string,
    requestCode: string,
    now: Date,
  ): Promise<string | undefined>;
}

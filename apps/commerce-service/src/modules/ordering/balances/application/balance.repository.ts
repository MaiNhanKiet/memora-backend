import type { BookedDay } from '../../../shared/deliveries/settle-hold';
import type { PaymentToPay } from '../../shared/application/payment-qrs';
import type {
  NoticedOrder,
  ReceivedMoney,
} from '../../shared/application/received-money';
import type { OpenBalance } from '../../../shared/orders/open-balances.port';

export const BALANCE_REPOSITORY = Symbol('BALANCE_REPOSITORY');

export type BalanceReceipt =
  /** The money counts for the order. */
  | {
      readonly kind: 'APPLIED';
      readonly paymentId: string;
      readonly order: NoticedOrder;
      /** Below 0: too much was paid. */
      readonly remainingVnd: bigint;
      /** The held day is booked now. */
      readonly booked?: BookedDay;
      /** Paid in full, but the time of the held day was over: the customer picks one again. */
      readonly needsDate: boolean;
    }
  /** Known already. */
  | { readonly kind: 'REPEATED' }
  /** The order was over before: the money has to go back. */
  | {
      readonly kind: 'LATE';
      readonly paymentId: string;
      readonly order: NoticedOrder;
    }
  /** Not what the QR asks for. It counts when the QR is closed. */
  | { readonly kind: 'OTHER_AMOUNT' }
  /** No balance has this code. */
  | { readonly kind: 'UNKNOWN' };

export interface BalanceRepository {
  /**
   * The one open balance of an order, for exactly what is left (ORD-17). `outdated`: it has to be closed
   * first. `refused`: a code of ORDER_REASONS.
   */
  open(input: {
    readonly orderId: string;
    readonly actorUserId: string;
    /** Staff in the store made it, not the customer. */
    readonly isStaff: boolean;
    /** For an order that is collected. With a delivery the QR ends with the hold. */
    readonly minutes: number;
    readonly now: Date;
  }): Promise<
    | { readonly payment: PaymentToPay }
    | { readonly outdated: OpenBalance }
    | { readonly refused: string }
  >;
  /**
   * In one transaction with the booking. `isFinal`: PayOS takes no more money for this code, so another
   * amount than the one asked for counts too.
   */
  receive(
    money: ReceivedMoney,
    options: {
      readonly isFinal: boolean;
      /** `delivery_cutoff_time` of the settings. */
      readonly cutoffTime: string;
      readonly now: Date;
    },
  ): Promise<BalanceReceipt>;
  /** Nobody paid it and nobody can any more: its hold ends too. Nothing when it changed meanwhile. */
  expire(balance: OpenBalance, now: Date): Promise<void>;
  /** Open balances past their time, or whose hold is, the oldest first. */
  listExpired(now: Date, limit: number): Promise<OpenBalance[]>;
  /** Orders with a hold past its time that nobody made a QR for. */
  listUnpaidHolds(now: Date, limit: number): Promise<string[]>;
  endUnpaidHold(orderId: string, now: Date): Promise<void>;
}

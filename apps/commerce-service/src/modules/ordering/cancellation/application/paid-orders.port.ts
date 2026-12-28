import type { ShortOrder } from '../../../shared/stock-levels/write-shortages';

export const PAID_ORDERS = Symbol('PAID_ORDERS');

export interface StaffCancel {
  readonly orderId: string;
  readonly reason: string;
  readonly refundVnd: bigint;
  readonly customerAgreed: boolean;
  readonly actorUserId: string;
  readonly now: Date;
}

export interface PaidOrders {
  /** In one transaction with all that follows. `refused`: a code of ORDER_REASONS, nothing changed. */
  cancel(input: StaffCancel): Promise<
    | {
        readonly paidVnd: bigint;
        readonly shortOrders: readonly ShortOrder[];
      }
    | { readonly refused: string }
  >;
}

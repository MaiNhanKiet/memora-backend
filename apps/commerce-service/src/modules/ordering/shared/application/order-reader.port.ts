import type { StoredOrder } from '../domain/stored-order';

export const ORDER_READER = Symbol('ORDER_READER');

export interface OrderReader {
  /** `customerId`: only when it is their order. Undefined for staff. */
  find(orderId: string, customerId?: string): Promise<StoredOrder | undefined>;
  /** It is still PENDING with this code. */
  isDepositOpen(paymentId: string, requestCode: string): Promise<boolean>;
}

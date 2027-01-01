import type { ReworkNote } from '../../../shared/ring-production/rework-notes';
import type { StoredOrder } from '../domain/stored-order';

export const ORDER_READER = Symbol('ORDER_READER');

export interface OrderReader {
  /** `customerId`: only when it is their order. Undefined for staff. */
  find(orderId: string, customerId?: string): Promise<StoredOrder | undefined>;
  /** Why rings of it were made again, the last decision first. */
  reworkNotes(orderId: string): Promise<ReworkNote[]>;
  /** From when the order can be cancelled without giving the deposit back. */
  depositKeepableFrom(orderId: string): Promise<Date | undefined>;
}

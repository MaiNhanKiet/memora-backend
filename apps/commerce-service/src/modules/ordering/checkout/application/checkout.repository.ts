import type { CartLine } from '../../../shared/cart-rings/cart-line';
import type { DepositToPay } from '../../shared/application/deposit-links';
import type { NewOrder } from '../domain/new-order';

export const CHECKOUT_REPOSITORY = Symbol('CHECKOUT_REPOSITORY');

export interface PlacedDeposit extends DepositToPay {
  readonly orderId: string;
}

export interface CheckoutRepository {
  cart(customerId: string): Promise<CartLine[]>;
  /**
   * The order and everything it consists of, and its designs leave the cart. The code of a refusal,
   * with nothing saved, when one of them is not in the cart any more or is not what was checked.
   */
  place(order: NewOrder): Promise<PlacedDeposit | string>;
}

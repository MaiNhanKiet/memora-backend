import type { CartLine } from '../domain/cart-line';

export const CUSTOMER_CARTS = Symbol('CUSTOMER_CARTS');
export const GUEST_CARTS = Symbol('GUEST_CARTS');

/** Carts by owner. Lines come back oldest first. */
export interface CartStore {
  list(ownerId: string): Promise<CartLine[]>;
  insert(ownerId: string, line: CartLine): Promise<void>;
  /** False, with nothing saved, when the line is gone or was changed after `readAt`. */
  replace(ownerId: string, line: CartLine, readAt: Date): Promise<boolean>;
  /** False when the cart has no such line. */
  remove(ownerId: string, lineId: string): Promise<boolean>;
}

/** `design.ring_designs` with status IN_CART. The owner is a `users.id`, a verified guest included. */
export interface CustomerCarts extends CartStore {
  /** All or nothing. A ring the cart already has gets the higher quantity. */
  addAll(ownerId: string, lines: readonly CartLine[]): Promise<void>;
}

/** Carts of guest sessions. */
export interface GuestCarts extends CartStore {
  /** Empties the cart in the same step, so the lines are given out once. */
  take(sessionId: string): Promise<CartLine[]>;
  putBack(sessionId: string, lines: readonly CartLine[]): Promise<void>;
}

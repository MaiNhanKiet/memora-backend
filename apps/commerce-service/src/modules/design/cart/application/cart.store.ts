import type { DesignStatus } from '@app/contracts';
import type {
  CartLine,
  PresetLine,
} from '../../../shared/cart-rings/cart-line';

export const CUSTOMER_CARTS = Symbol('CUSTOMER_CARTS');
export const GUEST_CARTS = Symbol('GUEST_CARTS');

/** A design of the customer that may go into the cart. */
export interface SavedDesign {
  readonly status: DesignStatus;
  /** Absent for a Custom ring: it comes in with the quote its customer accepts. */
  readonly line?: PresetLine;
}

/** Carts by owner. Lines come back oldest first. */
export interface CartStore {
  list(ownerId: string): Promise<CartLine[]>;
  insert(ownerId: string, line: PresetLine): Promise<void>;
  /**
   * False, with nothing saved, when the line is gone or was changed after `readAt`. Of a Custom ring
   * only the quantity is saved.
   */
  replace(ownerId: string, line: CartLine, readAt: Date): Promise<boolean>;
  /**
   * False when the cart has no such line. A saved design leaves the cart and stays a draft; the quote
   * of a Custom one can be accepted again while it is in time.
   */
  remove(ownerId: string, lineId: string): Promise<boolean>;
}

/** `design.ring_designs` with status IN_CART. The owner is a `users.id`, a verified guest included. */
export interface CustomerCarts extends CartStore {
  /** All or nothing. A ring the cart already has gets the higher quantity. */
  addAll(ownerId: string, lines: readonly PresetLine[]): Promise<void>;
  findDesign(
    ownerId: string,
    designId: string,
  ): Promise<SavedDesign | undefined>;
  /** Puts a Preset draft into the cart. False when it is gone or was changed after `readAt`. */
  takeIn(ownerId: string, line: PresetLine, readAt: Date): Promise<boolean>;
}

/** Carts of guest sessions. */
export interface GuestCarts extends CartStore {
  /** Empties the cart in the same step, so the lines are given out once. */
  take(sessionId: string): Promise<PresetLine[]>;
  putBack(sessionId: string, lines: readonly PresetLine[]): Promise<void>;
}

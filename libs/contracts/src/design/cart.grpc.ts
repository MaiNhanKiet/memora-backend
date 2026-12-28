// gRPC contracts of the V3 cart, mirrors proto/design/v1/cart.proto.
// int64 is a string on the wire (`longs: String`).

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { CatalogAssetLink, CatalogIssue } from '../catalog/catalog.grpc';
import type { VerifiedActor } from '../common/actor';
import type { PriceEstimateLine } from '../pricing/pricing.grpc';
import type { DesignEngraving, DesignType } from './design.grpc';

export const DESIGN_PACKAGE = 'memora.design.v1';
export const CART_SERVICE_NAME = 'CartService';

export const CART_LIMITS = {
  /** Lines one cart can hold. */
  ITEMS: 50,
  /** Rings of one line. */
  QUANTITY: 100,
  /** Stone choices of one ring. */
  STONES: 100,
  /** Stones of one choice. */
  STONE_QUANTITY: 1000,
} as const;

export const CART_REASONS = {
  /** 403: the account is not a customer. */
  CUSTOMER_ONLY: 'CART_CUSTOMER_ONLY',
  /** 404 */
  ITEM_NOT_FOUND: 'CART_ITEM_NOT_FOUND',
  /** 400: neither a ring nor a quantity. */
  NOTHING_TO_CHANGE: 'CART_NOTHING_TO_CHANGE',
  /** 409: more lines or rings than CART_LIMITS. */
  LIMIT_REACHED: 'CART_LIMIT_REACHED',
  /** 409: another change of the same item was saved first. */
  ITEM_CHANGED: 'CART_ITEM_CHANGED',
  /** 412 with details: the ring cannot be ordered as chosen. */
  ITEM_NOT_AVAILABLE: 'CART_ITEM_NOT_AVAILABLE',
  /** 412: the ring is engraved or Custom. Change its design instead. */
  EDIT_DESIGN: 'CART_EDIT_DESIGN',
  /** 412: a Custom ring enters the cart with its accepted quote. */
  QUOTE_REQUIRED: 'CART_QUOTE_REQUIRED',
} as const;

/** Codes in `issues` besides those of `configurations/validate` and `pricing/estimates`. */
export const CART_STOCK_ISSUES = {
  VARIANT: 'VARIANT_OUT_OF_STOCK',
  GEMSTONE: 'GEMSTONE_OUT_OF_STOCK',
} as const;

/** Code in `issues` of a Custom ring whose quote is over. */
export const CART_QUOTE_EXPIRED = 'QUOTE_EXPIRED';

export interface CartStone {
  positionCode: string;
  gemstoneId: string;
  quantity: number;
}

export interface CartRing {
  ringVariantId: string;
  /** Not on the wire when empty. */
  stones?: CartStone[];
}

export interface CartItemStone extends CartStone {
  sku?: string;
  name?: string;
}

export interface CartItem {
  itemId: string;
  /** '' for a Custom ring that did not start from a blank of the catalog. */
  ringVariantId: string;
  sku: string;
  templateId: string;
  templateName: string;
  materialName: string;
  ringSizeCode: string;
  innerDiameterMm: number;
  coverImage?: CatalogAssetLink;
  stones?: CartItemStone[];
  quantity: number;
  /** Absent when the ring cannot be priced, or its quote has expired. */
  unitPriceVnd?: string;
  subtotalVnd?: string;
  priceLines?: PriceEstimateLine[];
  issues?: CatalogIssue[];
  createdAt: string;
  updatedAt: string;
  designType: DesignType;
  designName?: string;
  engravings?: DesignEngraving[];
  memoryEnabled: boolean;
  /** Custom only: where the price comes from. */
  quote?: CartQuote;
}

export interface CartQuote {
  quoteId: string;
  quoteCode: string;
  validUntil: string;
}

export interface Cart {
  items?: CartItem[];
  totalVnd: string;
  canCheckout: boolean;
  pricedAt: string;
}

export interface CartRequest {
  actor: VerifiedActor;
}

/** Exactly one of `ring` and `designId`. */
export interface CartItemAddRequest {
  actor: VerifiedActor;
  ring?: CartRing;
  /** Absent: 1 for a ring, the quantity of the design for a design. */
  quantity?: number;
  designId?: string;
}

export interface CartItemUpdateRequest {
  actor: VerifiedActor;
  itemId: string;
  ring?: CartRing;
  quantity?: number;
}

export interface CartItemRemoveRequest {
  actor: VerifiedActor;
  itemId: string;
}

export interface CartCheckRequest {
  actor: VerifiedActor;
  itemIds: string[];
}

export interface CartClaimRequest {
  actor: VerifiedActor;
  guestSessionId: string;
}

export interface DesignCartServiceClient {
  getCart(request: CartRequest, metadata?: Metadata): Observable<Cart>;
  addCartItem(
    request: CartItemAddRequest,
    metadata?: Metadata,
  ): Observable<Cart>;
  updateCartItem(
    request: CartItemUpdateRequest,
    metadata?: Metadata,
  ): Observable<Cart>;
  removeCartItem(
    request: CartItemRemoveRequest,
    metadata?: Metadata,
  ): Observable<Cart>;
  checkCart(request: CartCheckRequest, metadata?: Metadata): Observable<Cart>;
  claimGuestCart(
    request: CartClaimRequest,
    metadata?: Metadata,
  ): Observable<Cart>;
}

// Contract gRPC của Commerce Cart (Domain Design), khớp proto/commerce/v1/cart.proto.

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { VerifiedActor } from '../common/actor';

export interface GemstoneSelectionItem {
  slotNumber: number;
  gemstoneOptionId: string;
  certifiedGemstoneId?: string;
}

export interface GemstoneSelectionUpdate {
  items: GemstoneSelectionItem[];
}

export interface CartItemDraft {
  draftId: string;
  templateVariantId: string;
  templateCode: string;
  templateName: string;
  materialName: string;
  standardSize: number;
  targetSize: number;
  personalizationPackage: string;
  memoryEnabled: boolean;
  maintenancePlan?: string;
  gemstoneSelections: GemstoneSelectionItem[];
  estimatedPrice: number;
  currency: string;
  estimatedPriceAt: string;
  status: string;
  createdAt: string;
  /** Draft row updated_at; send back as expectedDrafts[].updatedAt at checkout. */
  updatedAt: string;
  /** Draft's own ring need is covered by sellable stock; set by GetCart only. */
  inStock?: boolean;
}

export interface GetCartRequest {
  actor: VerifiedActor;
}

export interface GetCartResponse {
  id: string;
  status: string;
  itemsCount: number;
  totalEstimatedPrice: number;
  currency: string;
  expiresAt?: string;
  items: CartItemDraft[];
}

export interface AddCartItemRequest {
  actor: VerifiedActor;
  templateVariantId: string;
  targetSize: number;
  gemstoneSelections: GemstoneSelectionItem[];
  personalizationPackage: string;
  memoryEnabled: boolean;
  maintenancePlan?: string;
}

export interface AddCartItemResponse {
  item: CartItemDraft;
  itemsCount: number;
  totalEstimatedPrice: number;
  currency: string;
}

export interface UpdateCartItemRequest {
  gemstoneSelectionUpdate?: GemstoneSelectionUpdate;
  actor: VerifiedActor;
  draftId: string;
  targetSize?: number;
  personalizationPackage?: string;
  memoryEnabled?: boolean;
  maintenancePlan?: string;
  /** Switch to another ACTIVE variant of the same ring template (material change). */
  templateVariantId?: string;
}

export interface UpdateCartItemResponse {
  item: CartItemDraft;
  totalEstimatedPrice: number;
  currency: string;
}

export interface RemoveCartItemRequest {
  actor: VerifiedActor;
  draftId: string;
}

export interface RemoveCartItemResponse {
  removedDraftId: string;
  itemsCount: number;
  totalEstimatedPrice: number;
  currency: string;
}

export interface ValidateCheckoutRequest {
  actor: VerifiedActor;
  selectedDraftIds: string[];
}

export interface CheckoutValidationIssue {
  draftId: string;
  code: string;
  message: string;
}

/** One price line of the final total. The delivery line has an empty draftId. */
export interface CheckoutPriceLine {
  draftId: string;
  componentType: string;
  description?: string;
  quantity: number;
  unitAmount: number;
  lineAmount: number;
}

export interface ValidateCheckoutResponse {
  isValid: boolean;
  totalEstimatedPrice: number;
  currency: string;
  issues: CheckoutValidationIssue[];
  priceLines: CheckoutPriceLine[];
  deliveryAmount: number;
  /** Total the customer confirms (lines + delivery); send it as expectedTotal. */
  finalTotal: number;
  /** True when every selected ring is All-NONE and valid: checkout can confirm the Final Quote. */
  autoFinalQuoteEligible: boolean;
}

export interface AbandonCartRequest {
  actor: VerifiedActor;
  expectedCartId: string;
}

export interface AbandonCartResponse {
  cartId: string;
  status: string;
}

// DESIG-007: Get Design Draft
export interface GetDesignDraftRequest {
  includeSharePreview?: boolean;
  actor: VerifiedActor;
  draftId: string;
}

export interface GetDesignDraftResponse {
  sanitizedSnapshotJson?: string;
  draft: CartItemDraft;
}

// DESIG-008: Duplicate Design Draft
export interface DuplicateDesignDraftRequest {
  idempotencyKey?: string;
  actor: VerifiedActor;
  draftId: string;
}

export interface DuplicateDesignDraftResponse {
  draft: CartItemDraft;
  itemsCount: number;
  totalEstimatedPrice: number;
  currency: string;
}

// DESIG-009: Create Design Share Link
export interface CreateDesignShareLinkRequest {
  draftId: string;
  expiresInDays?: number;
  actor: VerifiedActor;
}

export interface CreateDesignShareLinkResponse {
  linkId: string;
  code: string;
  shareUrl: string;
  status: string;
  expiresAt: string;
}

// DESIG-010: Revoke Design Share Link
export interface RevokeDesignShareLinkRequest {
  designCode?: boolean;
  draftId: string;
  linkId: string;
  actor: VerifiedActor;
}

export interface RevokeDesignShareLinkResponse {
  success: boolean;
  message: string;
}

/**
 * 409 message codes of the guest cart claim (POST /cart/claim-guest, FE review 10/12 item 02).
 * CART_CLAIM_IN_PROGRESS: a guest draft write met a running claim of the same guest session.
 * CART_ALREADY_CLAIMED: the guest cart was already moved (a guest draft write, or a claim by
 * another user). A repeat claim by the same user returns the stored result instead.
 */
export const CART_CLAIM_IN_PROGRESS = 'CART_CLAIM_IN_PROGRESS';
export const CART_ALREADY_CLAIMED = 'CART_ALREADY_CLAIMED';

export interface ClaimGuestCartRequest {
  actor: VerifiedActor;
  guestSessionId: string;
}

export interface ClaimGuestCartResponse {
  cartId: string;
  drafts: {
    sourceDraftId: string;
    draftId: string;
    previousEstimatedPrice: number;
    estimatedPrice: number;
    priceChanged: boolean;
  }[];
  issues: CheckoutValidationIssue[];
}

export interface IssueDesignCodeRequest {
  actor: VerifiedActor;
  draftId: string;
}

export interface DesignCodeRequest {
  actor: VerifiedActor;
  code: string;
  gemstoneSelections?: GemstoneSelectionItem[];
  previewEstimatedPrice?: number;
  expectedSourceRevision?: string;
}

export interface PreviewDesignCodeResponse {
  templateVariantId: string;
  targetSize: number;
  personalizationPackage: string;
  maintenancePlan?: string;
  gemstoneSelections: GemstoneSelectionItem[];
  requiredCertifiedSlots: number[];
  estimatedPrice?: number;
  currency: string;
  expiresAt: string;
  sourceRevision: string;
}

export interface RedeemDesignCodeResponse {
  draft: CartItemDraft;
  estimatedPrice: number;
  currency: string;
  priceChanged: boolean;
  previousEstimatedPrice?: number;
}

export interface CartServiceClient {
  claimGuestCart(
    request: ClaimGuestCartRequest,
    metadata?: Metadata,
  ): Observable<ClaimGuestCartResponse>;
  issueDesignCode(
    request: IssueDesignCodeRequest,
    metadata?: Metadata,
  ): Observable<CreateDesignShareLinkResponse>;
  previewDesignCode(
    request: DesignCodeRequest,
    metadata?: Metadata,
  ): Observable<PreviewDesignCodeResponse>;
  redeemDesignCode(
    request: DesignCodeRequest,
    metadata?: Metadata,
  ): Observable<RedeemDesignCodeResponse>;
  getCart(
    request: GetCartRequest,
    metadata?: Metadata,
  ): Observable<GetCartResponse>;
  addCartItem(
    request: AddCartItemRequest,
    metadata?: Metadata,
  ): Observable<AddCartItemResponse>;
  updateCartItem(
    request: UpdateCartItemRequest,
    metadata?: Metadata,
  ): Observable<UpdateCartItemResponse>;
  removeCartItem(
    request: RemoveCartItemRequest,
    metadata?: Metadata,
  ): Observable<RemoveCartItemResponse>;
  validateCheckout(
    request: ValidateCheckoutRequest,
    metadata?: Metadata,
  ): Observable<ValidateCheckoutResponse>;
  abandonCart(
    request: AbandonCartRequest,
    metadata?: Metadata,
  ): Observable<AbandonCartResponse>;
  getDesignDraft(
    request: GetDesignDraftRequest,
    metadata?: Metadata,
  ): Observable<GetDesignDraftResponse>;
  duplicateDesignDraft(
    request: DuplicateDesignDraftRequest,
    metadata?: Metadata,
  ): Observable<DuplicateDesignDraftResponse>;
  createDesignShareLink(
    request: CreateDesignShareLinkRequest,
    metadata?: Metadata,
  ): Observable<CreateDesignShareLinkResponse>;
  revokeDesignShareLink(
    request: RevokeDesignShareLinkRequest,
    metadata?: Metadata,
  ): Observable<RevokeDesignShareLinkResponse>;
}

export interface CartServiceHandler {
  claimGuestCart(
    request: ClaimGuestCartRequest,
  ): Promise<ClaimGuestCartResponse> | ClaimGuestCartResponse;
  issueDesignCode(
    request: IssueDesignCodeRequest,
  ): Promise<CreateDesignShareLinkResponse> | CreateDesignShareLinkResponse;
  previewDesignCode(
    request: DesignCodeRequest,
  ): Promise<PreviewDesignCodeResponse> | PreviewDesignCodeResponse;
  redeemDesignCode(
    request: DesignCodeRequest,
  ): Promise<RedeemDesignCodeResponse> | RedeemDesignCodeResponse;
  getCart(request: GetCartRequest): Promise<GetCartResponse>;
  addCartItem(request: AddCartItemRequest): Promise<AddCartItemResponse>;
  updateCartItem(
    request: UpdateCartItemRequest,
  ): Promise<UpdateCartItemResponse>;
  removeCartItem(
    request: RemoveCartItemRequest,
  ): Promise<RemoveCartItemResponse>;
  validateCheckout(
    request: ValidateCheckoutRequest,
  ): Promise<ValidateCheckoutResponse>;
  abandonCart(request: AbandonCartRequest): Promise<AbandonCartResponse>;
  getDesignDraft(
    request: GetDesignDraftRequest,
  ): Promise<GetDesignDraftResponse>;
  duplicateDesignDraft(
    request: DuplicateDesignDraftRequest,
  ): Promise<DuplicateDesignDraftResponse>;
  createDesignShareLink(
    request: CreateDesignShareLinkRequest,
  ): Promise<CreateDesignShareLinkResponse>;
  revokeDesignShareLink(
    request: RevokeDesignShareLinkRequest,
  ): Promise<RevokeDesignShareLinkResponse>;
}

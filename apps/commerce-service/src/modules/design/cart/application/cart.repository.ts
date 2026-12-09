import type {
  ClaimGuestCartResponse,
  GemstoneSelectionItem,
} from '@app/contracts';
import type { ValidatedGemstoneSelection } from '../../../shared/gemstone-configuration/domain/validated-gemstone-selection';
import type { SellableStock } from '../../../shared/sellable-stock/domain/sellable-stock';

export const CART_REPOSITORY = Symbol('CART_REPOSITORY');

/** A gemstone selection that no longer fits the variant the draft switches to. */
export interface VariantChangeGemstoneConflict {
  readonly slotNumber: number;
  readonly gemstoneOptionId?: string;
  readonly reason: 'NOT_COMPATIBLE' | 'REQUIRED';
}

export type VariantChangeInspection =
  | { readonly kind: 'UNAVAILABLE' }
  | { readonly kind: 'OTHER_TEMPLATE' }
  | {
      readonly kind: 'OK';
      readonly standardSize: number;
      readonly maxUpDelta: number;
      readonly maxDownDelta: number;
      readonly gemstoneConflicts: readonly VariantChangeGemstoneConflict[];
    };

export interface CartActor {
  readonly userId?: string;
  readonly guestSessionId?: string;
}

export interface CartDraftVariantInfo {
  readonly standardSize: number;
  readonly materialName: string;
  readonly templateCode: string;
  readonly templateName: string;
  readonly glbAssetKey?: string;
}

export interface CartDraftRecord {
  readonly id: string;
  readonly cartId?: string;
  readonly ownerUserId?: string;
  readonly guestSessionId?: string;
  readonly cartOwnerUserId?: string;
  readonly cartGuestSessionId?: string;
  readonly cartStatus?: string;
  readonly cartExpiresAt?: Date;
  readonly templateVariantId: string;
  readonly targetSize: number;
  readonly personalizationPackage: string;
  readonly memoryEnabled: boolean;
  readonly gemstoneConfigJson: unknown;
  readonly estimatedPrice: number;
  readonly currency: string;
  readonly estimatedPriceAt?: Date;
  readonly status: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly variant?: CartDraftVariantInfo;
}

export interface CartRecord {
  readonly id: string;
  readonly userId?: string;
  readonly guestSessionId?: string;
  readonly status: string;
  readonly expiresAt?: Date;
  readonly drafts: readonly CartDraftRecord[];
}

export interface DesignShareCodeRecord {
  readonly id: string;
  readonly ringDesignDraftId: string;
  readonly status: string;
  readonly expiresAt: Date;
}

export interface CreateCartDraftInput {
  readonly cartId: string;
  readonly ownerUserId?: string;
  readonly guestSessionId?: string;
  readonly templateVariantId: string;
  readonly targetSize: number;
  readonly gemstoneConfigJson: object;
  readonly personalizationPackage: string;
  readonly memoryEnabled: boolean;
  readonly estimatedPrice: number;
  readonly currency: string;
}

export interface UpdateCartDraftInput {
  readonly templateVariantId?: string;
  readonly targetSize?: number;
  readonly personalizationPackage?: string;
  readonly memoryEnabled?: boolean;
  readonly estimatedPrice?: number;
  readonly estimatedPriceAt?: Date;
  readonly gemstoneConfigJson?: object;
}

export interface CartDraftPrice {
  readonly total: number;
  readonly currency: string;
  readonly certifiedPriceVersionIds: string[];
}

export interface DesignCodeSource {
  readonly draft: CartDraftRecord;
  readonly expiresAt: Date;
}

export interface CartRepository {
  validateGemstoneSelections(
    variantId: string,
    selections: readonly GemstoneSelectionItem[],
  ): Promise<ValidatedGemstoneSelection[]>;
  findActiveCartByActor(actor: CartActor): Promise<CartRecord | undefined>;
  findOrCreateActiveCart(
    actor: CartActor,
    expiresAt?: Date,
  ): Promise<CartRecord>;
  findDraftById(draftId: string): Promise<CartDraftRecord | undefined>;
  createDraft(
    data: CreateCartDraftInput,
    duplicate?: { id: string; source: CartDraftRecord },
  ): Promise<CartDraftRecord>;
  claimGuestCart(
    userId: string,
    guestSessionId: string,
  ): Promise<ClaimGuestCartResponse>;
  priceDraft(
    draft: CartDraftRecord,
    selections: GemstoneSelectionItem[],
  ): Promise<CartDraftPrice>;
  findDesignCodeSource(codeHash: string): Promise<DesignCodeSource | undefined>;
  /** The draft a USED code was redeemed into, only when it belongs to this actor and is still in a cart. */
  findRedeemedDesignCodeDraft(
    codeHash: string,
    actor: CartActor,
  ): Promise<CartDraftRecord | undefined>;
  redeemDesignCode(
    codeHash: string,
    source: CartDraftRecord,
    cart: CartRecord,
    actor: CartActor,
    selections: GemstoneSelectionItem[],
    expectedPrice?: number,
    expectedSourceRevision?: string,
  ): Promise<CartDraftRecord>;
  /** Sellable ring blanks / ordinary gemstone units for the customer stock check. */
  findSellableStock(input: {
    variantIds: readonly string[];
    gemstoneOptionIds: readonly string[];
  }): Promise<SellableStock>;
  /** Checks a same-template variant switch against the kept or sent gemstone selections. */
  inspectVariantChange(input: {
    currentVariantId: string;
    newVariantId: string;
    selections: readonly GemstoneSelectionItem[];
  }): Promise<VariantChangeInspection>;
  updateDraft(
    draftId: string,
    data: UpdateCartDraftInput,
    actor: CartActor,
    cartId: string | undefined,
  ): Promise<CartDraftRecord>;
  deleteDraft(draft: CartDraftRecord, actor: CartActor): Promise<void>;
  abandonActiveCart(actor: CartActor, expectedCartId: string): Promise<boolean>;
  createDesignShareCode(params: {
    draftId: string;
    codeHash: string;
    expiresAt: Date;
    activeSource?: { actor: CartActor; draft: CartDraftRecord };
  }): Promise<DesignShareCodeRecord>;
  findDesignCodeById(
    linkId: string,
    draftId: string,
    designCode?: boolean,
  ): Promise<DesignShareCodeRecord | undefined>;
  revokeDesignShareCode(linkId: string): Promise<void>;
}

const GUEST_CART_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function ensureActiveCart(
  repository: CartRepository,
  actor: CartActor,
): Promise<CartRecord> {
  const expiresAt = actor.guestSessionId
    ? new Date(Date.now() + GUEST_CART_TTL_MS)
    : undefined;

  return repository.findOrCreateActiveCart(actor, expiresAt);
}

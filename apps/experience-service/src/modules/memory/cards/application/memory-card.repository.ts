export const MEMORY_CARD_REPOSITORY = Symbol('MEMORY_CARD_REPOSITORY');

export interface MemoryCardAccessGrantRecord {
  readonly id: string;
  readonly status: string;
  readonly granteeUserId?: string;
}

export interface MemoryCardRecord {
  readonly id: string;
  readonly ringItemId: string;
  readonly ownerCustomerIdentityId: string;
  readonly ownerEmail: string;
  readonly status: string;
  readonly activatedAt?: Date;
  readonly pinHash?: string;
  readonly pinFailedAttempts: number;
  readonly pinLockedUntil?: Date;
  readonly pinUpdatedAt?: Date;
  readonly arTargetAssetKey?: string;
  /** Template chosen by the owner; absent means the default look. */
  readonly templateId?: string;
  /** Template version pinned when the owner chose the template (MK-03). */
  readonly templateVersion?: number;
  /** Show the processed FP/SW signature on the memory artwork. */
  readonly signatureVisible: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly deletedAt?: Date;
}

export interface MemoryCardWithGrantsRecord extends MemoryCardRecord {
  readonly accessGrants: readonly MemoryCardAccessGrantRecord[];
}

export interface ProvisionMemoryCardInput {
  readonly ringItemId: string;
  readonly ownerCustomerIdentityId: string;
  readonly ownerEmail: string;
}

export interface PinVerificationInput {
  readonly cardId: string;
  readonly expectedPinHash: string;
  readonly matches: boolean;
  readonly maxFailedAttempts: number;
  readonly lockDurationMs: number;
}

export type PinVerificationResult =
  | { readonly kind: 'verified' }
  | { readonly kind: 'invalid'; readonly failedAttempts: number }
  | { readonly kind: 'locked'; readonly lockedUntil: Date }
  | { readonly kind: 'stale' };

/** Card statuses whose contents and look the owner may still edit. */
export const EDITABLE_MEMORY_CARD_STATUSES: readonly string[] = [
  'PENDING',
  'ACTIVE',
];

/** MK-03 options of a template choice. Absent fields keep what the card has. */
export interface SetCardTemplateOptions {
  /** Version the client renders; must equal the template's current version. */
  readonly expectedVersion?: number;
  readonly signatureVisible?: boolean;
}

export type SetCardTemplateOutcome =
  | {
      readonly kind: 'updated' | 'unchanged';
      readonly templateVersion?: number;
      readonly signatureVisible: boolean;
    }
  | { readonly kind: 'card_not_found' }
  | { readonly kind: 'card_not_editable' }
  | { readonly kind: 'template_unavailable' }
  | { readonly kind: 'version_changed'; readonly currentVersion: number };

export interface MemoryCardRepository {
  listCardsByOwner(
    ownerCustomerIdentityId: string,
    skip: number,
    take: number,
  ): Promise<{
    readonly items: readonly MemoryCardRecord[];
    readonly total: number;
  }>;
  /**
   * Cards the account owns plus cards shared with it through an ACTIVE grant linked to `userId`.
   * Revoked or unlinked grants are excluded, so a revoked shared card disappears at once.
   */
  listCardsForAccount(
    ownerCustomerIdentityId: string,
    granteeUserId: string,
    skip: number,
    take: number,
  ): Promise<{
    readonly items: readonly MemoryCardRecord[];
    readonly total: number;
  }>;
  findById(cardId: string): Promise<MemoryCardWithGrantsRecord | undefined>;
  findByRingItemId(ringItemId: string): Promise<MemoryCardRecord | undefined>;
  /**
   * AR scan (2026-12-11): ACTIVE, non-deleted cards with both an AR target and a PIN, most
   * recently updated first, at most `limit`.
   */
  listArScanTargets(limit: number): Promise<MemoryCardRecord[]>;
  provisionCard(data: ProvisionMemoryCardInput): Promise<MemoryCardRecord>;
  /** Idempotent. Returns false when the ring item has no non-deleted card. */
  setArTargetAssetKey(
    ringItemId: string,
    arTargetAssetKey: string,
  ): Promise<boolean>;
  activateCard(
    cardId: string,
    initialPinHash?: string,
  ): Promise<MemoryCardRecord | undefined>;
  setupPin(
    cardId: string,
    pinHash: string,
  ): Promise<MemoryCardRecord | undefined>;
  resetVerifiedPin(
    cardId: string,
    expectedPinHash: string,
    newPinHash: string,
  ): Promise<MemoryCardRecord | undefined>;
  changeVerifiedPin(
    cardId: string,
    expectedPinHash: string,
    newPinHash: string,
  ): Promise<MemoryCardRecord | undefined>;
  applyPinVerification(
    input: PinVerificationInput,
  ): Promise<PinVerificationResult>;
  /**
   * Sets (or clears, with null) the template of an owned, editable card. A new template must be
   * ACTIVE; the card's current template is accepted unchanged whatever its status.
   * The template version is pinned when the template changes, or when the client sends the
   * version it renders (choosing the same template again). Only the look columns change:
   * updated_at, and so the content revision, stays as it is.
   */
  setCardTemplate(
    cardId: string,
    ownerCustomerIdentityId: string,
    templateId: string | null,
    options?: SetCardTemplateOptions,
  ): Promise<SetCardTemplateOutcome>;
}

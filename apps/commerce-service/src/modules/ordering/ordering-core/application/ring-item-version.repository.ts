export const RING_ITEM_VERSION_REPOSITORY = Symbol(
  'RING_ITEM_VERSION_REPOSITORY',
);

export interface CreatedVersionOutcome {
  orderId: string;
  ringItemId: string;
  versionId: string;
  versionNo: number;
  status: string;
  parentVersionId: string;
  previousStatus: string;
}

export type CreateFromCurrentOutcome =
  | ({ kind: 'CREATED' | 'ALREADY' } & CreatedVersionOutcome)
  | { kind: 'NOT_FOUND' }
  | { kind: 'NOT_CURRENT' }
  | { kind: 'NOT_ALLOWED'; status: string }
  | { kind: 'IN_REVIEW' }
  | { kind: 'DRAFT_OPEN' }
  | { kind: 'QUOTA_USED' };

export interface CreateFromCurrentInput {
  readonly ringItemId: string;
  readonly baseVersionId: string;
  readonly changeReason: string;
  readonly createdByUserId?: string;
  readonly createdByCustomerIdentityId?: string;
  /** CUSTOMER_EDIT | MANAGER_REQUESTED; absent: derived from the base status. */
  readonly revisionKind?: string;
}

export type DiscardDraftOutcome =
  | {
      kind: 'DISCARDED';
      orderId: string;
      ringItemId: string;
      draftVersionId: string;
      draftVersionNo: number;
      previousStatus: string;
      restoredVersionId: string;
    }
  | { kind: 'NOT_FOUND' }
  | { kind: 'NOT_CURRENT'; currentVersionId: string }
  | { kind: 'DRAFT_NOT_FOUND' };

export type ConfirmDesignOutcome =
  | {
      kind: 'CONFIRMED' | 'ALREADY';
      ringItemId: string;
      versionId: string;
      confirmedAt: Date;
    }
  | { kind: 'NOT_FOUND' }
  | { kind: 'NOT_CURRENT'; currentVersionId: string }
  | { kind: 'NOT_APPROVED' };

export interface RingItemVersionRepository {
  /**
   * Creates version N+1 as a DRAFT copy of the current version (fields and gemstones) and makes
   * it current. The base is not superseded: a SUBMITTED base becomes WITHDRAWN (never while
   * IN_REVIEW), MANAGER_APPROVED / CHANGES_REQUESTED keep their status until the new version is
   * submitted. Final quotes and confirmations are invalidated in the same transaction. A repeat
   * returns the first new version (ALREADY).
   */
  createFromCurrent(
    input: CreateFromCurrentInput,
  ): Promise<CreateFromCurrentOutcome>;

  /** Drops an unsubmitted revision draft and restores its parent as the current version. */
  discardDraft(input: {
    ringItemId: string;
    draftVersionId: string;
  }): Promise<DiscardDraftOutcome>;

  /** Customer confirms the current MANAGER_APPROVED version (idempotent). */
  confirmDesign(input: {
    ringItemId: string;
    versionId: string;
  }): Promise<ConfirmDesignOutcome>;
}

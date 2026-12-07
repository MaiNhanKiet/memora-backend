export const CLAIM_HANDBACK_REPOSITORY = Symbol('CLAIM_HANDBACK_REPOSITORY');

/** Facts about the claim a handback session belongs to. */
export interface ClaimHandbackContext {
  readonly claimId: string;
  readonly orderId: string;
  readonly ringItemId: string;
  readonly requesterIdentityId: string;
  readonly status: string;
  /** `to_holder_type` of the latest custody event. */
  readonly latestHolderType?: string;
}

export interface ClaimHandbackSession {
  readonly id: string;
  readonly claimId: string;
  readonly orderId: string;
  readonly status: string;
  readonly expiresAt: Date;
  readonly nonce: string;
  readonly tokenHash: string;
  readonly verifiedAt?: Date;
  /** Set only by `findLatestSession`, from the handback handover record. */
  readonly completedAt?: Date;
}

export interface ClaimHandbackReceipt {
  readonly id: string;
  readonly completedAt: Date;
}

export interface ClaimHandbackRepository {
  getContext(claimId: string): Promise<ClaimHandbackContext>;
  /** Session of an AFTER_SALES_RETURN handover, or null when the id is not one. */
  findSession(sessionId: string): Promise<ClaimHandbackSession | null>;
  /**
   * Under the claim lock: replays by session id, returns the active session of the claim, or
   * creates a new one after `assertReady` accepts the claim.
   */
  create(
    session: ClaimHandbackSession,
    recipientName: string,
    staffUserId: string,
    assertReady: (context: ClaimHandbackContext) => void,
  ): Promise<ClaimHandbackSession>;
  /** The active (CREATED and unexpired, or VERIFIED) session of the claim, or null. */
  findActiveSession(claimId: string): Promise<ClaimHandbackSession | null>;
  /** The most recent session of the claim in any status, or null. */
  findLatestSession(claimId: string): Promise<ClaimHandbackSession | null>;
  verify(
    session: ClaimHandbackSession,
    verifierId: string,
  ): Promise<ClaimHandbackSession>;
  /** Writes the handover record, the RETURNED_TO_CUSTOMER custody event and the claim event. */
  complete(
    session: ClaimHandbackSession,
    actorId: string,
    notes: string | undefined,
    assertReady: (context: ClaimHandbackContext) => void,
  ): Promise<ClaimHandbackReceipt>;
}

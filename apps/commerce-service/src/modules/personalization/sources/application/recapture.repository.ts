/**
 * PERSO-041 persistence port. Object keys stay server side: the use case needs them only to
 * delete the replaced biometric files.
 */
export interface RecaptureCandidate {
  readonly sourceId: string;
  readonly sourceType: string;
  readonly status: string;
  readonly orderId: string | undefined;
  /** Consent of the capture session that produced the source. */
  readonly consentId: string | undefined;
  readonly consentStatus: string | undefined;
  /** Ring items with an active binding to the source. */
  readonly ringItemIds: readonly string[];
}

export interface DiscardInput {
  readonly sourceId: string;
  readonly consentId: string;
  readonly managerUserId: string;
  readonly reason: string;
  readonly now: Date;
}

export interface RecaptureRepository {
  /** Undefined when the source is missing or already DELETED. */
  findCandidate(sourceId: string): Promise<RecaptureCandidate | undefined>;

  /**
   * One transaction under the consent lock of capture sessions: the source becomes DELETED
   * (reason and approver kept) and its bindings are released. Returns the object keys to
   * delete, or undefined when the source was already DELETED. Re-reads the consent under the
   * lock and throws the CONSENT_NOT_ACCEPTED conflict when it is no longer ACCEPTED.
   */
  discard(input: DiscardInput): Promise<readonly string[] | undefined>;
}

export const RECAPTURE_REPOSITORY = Symbol('RECAPTURE_REPOSITORY');

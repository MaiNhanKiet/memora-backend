export const CAPTURE_SESSIONS_ON_CONSENT_REVOKED = Symbol(
  'CAPTURE_SESSIONS_ON_CONSENT_REVOKED',
);

/**
 * Called after a consent is revoked so the capture sessions still open for it are
 * cancelled (their pending images deleted, the device told to stop). Implemented by the
 * fingerprint-capture feature; the consent feature never imports capture internals.
 */
export interface CaptureSessionsOnConsentRevoked {
  cancelOpenSessions(input: {
    consentId: string;
    /** The customer who revoked; recorded as the actor of the cancellation. */
    revokedByCustomerIdentityId: string;
  }): Promise<void>;
}

/**
 * Stable reason codes. They travel as the exception message; the Gateway forwards 4xx
 * messages unchanged. `OPEN_CLAIM_EXISTS` carries the open claim id after a colon
 * (`OPEN_CLAIM_EXISTS:<claimId>`) because the shared error body has no extra fields.
 */
export const ClaimReason = {
  ORDER_NOT_HANDED_OVER: 'ORDER_NOT_HANDED_OVER',
  OPEN_CLAIM_EXISTS: 'OPEN_CLAIM_EXISTS',
  CLAIM_NOT_OPEN: 'CLAIM_NOT_OPEN',
  INVALID_CLAIM_TRANSITION: 'INVALID_CLAIM_TRANSITION',
  EVIDENCE_CHANGED: 'EVIDENCE_CHANGED',
  WARRANTY_EXPIRED: 'WARRANTY_EXPIRED',
  RETURN_WINDOW_CLOSED: 'RETURN_WINDOW_CLOSED',
  CLAIM_NOT_CANCELLABLE: 'CLAIM_NOT_CANCELLABLE',
  UPLOAD_MISSING: 'UPLOAD_MISSING',
  UPLOAD_INVALID: 'UPLOAD_INVALID',
  REQUEST_ID_IN_USE: 'REQUEST_ID_IN_USE',
  STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
} as const;

export function openClaimExistsMessage(claimId: string): string {
  return `${ClaimReason.OPEN_CLAIM_EXISTS}:${claimId}`;
}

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
  CLAIM_NOT_CANCELLABLE: 'CLAIM_NOT_CANCELLABLE',
  UPLOAD_MISSING: 'UPLOAD_MISSING',
  UPLOAD_INVALID: 'UPLOAD_INVALID',
  CLAIM_NOT_READY_FOR_REPAIR: 'CLAIM_NOT_READY_FOR_REPAIR',
  OPEN_CLAIM_WORK_ORDER_EXISTS: 'OPEN_CLAIM_WORK_ORDER_EXISTS',
  ORIGINAL_PACKAGE_MISSING: 'ORIGINAL_PACKAGE_MISSING',
  RETURN_NOT_RECEIVED: 'RETURN_NOT_RECEIVED',
  REPAIR_NOT_COMPLETED: 'REPAIR_NOT_COMPLETED',
  QC_NOT_INDEPENDENT: 'QC_NOT_INDEPENDENT',
  CLAIM_NOT_READY_FOR_RETURN: 'CLAIM_NOT_READY_FOR_RETURN',
  CLAIM_OBLIGATIONS_PENDING: 'CLAIM_OBLIGATIONS_PENDING',
  REQUEST_ID_IN_USE: 'REQUEST_ID_IN_USE',
  STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
} as const;

export function openClaimExistsMessage(claimId: string): string {
  return `${ClaimReason.OPEN_CLAIM_EXISTS}:${claimId}`;
}

/** `CLAIM_OBLIGATIONS_PENDING:<ITEM>,<ITEM>` lists what is still missing, like OPEN_CLAIM_EXISTS carries the id. */
export function obligationsPendingMessage(missing: readonly string[]): string {
  return `${ClaimReason.CLAIM_OBLIGATIONS_PENDING}:${missing.join(',')}`;
}

import type {
  ClaimEligibilityPreview,
  ClaimStatus,
  PhysicalClaimType,
} from '@app/contracts';

const HCMC_OFFSET = 7 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

/** Claims in these statuses no longer count as the open claim of a ring and accept no evidence. */
export const TERMINAL_CLAIM_STATUSES = [
  'CLOSED',
  'REJECTED',
  'CANCELLED',
] as const satisfies readonly ClaimStatus[];

/**
 * Statuses a customer may cancel from (MF04 5.3). Cancelling is refused once the Store
 * holds the ring (chain of custody).
 */
export const CANCELLABLE_CLAIM_STATUSES = [
  'SUBMITTED',
  'TRIAGE_PENDING',
  'DECISION_PENDING',
  'NEED_MORE_INFO',
] as const satisfies readonly ClaimStatus[];

export function isTerminalClaimStatus(status: string): boolean {
  return (TERMINAL_CLAIM_STATUSES as readonly string[]).includes(status);
}

/**
 * C-ETA: the customer's expected completion date, the Vietnam calendar date (YYYY-MM-DD) of the
 * Manager's target completion. Undefined while no target is set and once the work is done
 * (READY_FOR_RETURN) or the claim ended. Internal SLA deadlines are never used.
 */
export function estimatedCompletionDate(
  status: string,
  targetCompletionAt: Date | null | undefined,
): string | undefined {
  if (
    !targetCompletionAt ||
    status === 'READY_FOR_RETURN' ||
    isTerminalClaimStatus(status)
  )
    return undefined;
  return new Date(targetCompletionAt.getTime() + HCMC_OFFSET)
    .toISOString()
    .slice(0, 10);
}

export function isCancellableClaimStatus(status: string): boolean {
  return (CANCELLABLE_CLAIM_STATUSES as readonly string[]).includes(status);
}

/** Adds calendar months in Ho Chi Minh City time, clamping to the last day of the month. */
export function addMonthsHcmc(fromMs: number, months: number): number {
  const local = new Date(fromMs + HCMC_OFFSET);
  const target = local.getUTCMonth() + months;
  const year = local.getUTCFullYear() + Math.floor(target / 12);
  const month = ((target % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return (
    local.setUTCFullYear(year, month, Math.min(local.getUTCDate(), lastDay)) -
    HCMC_OFFSET
  );
}

/** Warranty (12 months, Ho Chi Minh City calendar) and direct return (7 days) windows at submission. */
export function eligibilityPreview(
  handedOverAt: string,
  submittedAt: string,
): ClaimEligibilityPreview {
  const handover = Date.parse(handedOverAt);
  const submitted = Date.parse(submittedAt);
  const warrantyUntil = addMonthsHcmc(handover, 12);
  const directReturnUntil = handover + 7 * DAY;
  return {
    warrantyUntil: new Date(warrantyUntil).toISOString(),
    withinWarrantyWindow: submitted >= handover && submitted <= warrantyUntil,
    directReturnUntil: new Date(directReturnUntil).toISOString(),
    withinDirectReturnWindow:
      submitted >= handover && submitted <= directReturnUntil,
    maintenancePlanCoverage: 'NOT_EVALUATED',
  };
}

/**
 * Automatic triage hint (P4). Advisory only: it never changes `claim_type`, which stays
 * what the customer asked for until the Manager decides.
 */
export function systemSuggestion(
  eligibility: ClaimEligibilityPreview,
  requestedType: PhysicalClaimType,
): PhysicalClaimType {
  if (eligibility.withinDirectReturnWindow && requestedType === 'RETURN') {
    return 'RETURN';
  }
  return eligibility.withinWarrantyWindow ? 'WARRANTY' : 'MAINTENANCE';
}

export function claimOpenKey(ringItemId: string): string {
  return `memora:claim-ring:${ringItemId.toLowerCase()}`;
}

export function evidenceObjectKey(claimId: string, uploadId: string): string {
  return `after-sales/claims/${claimId}/evidence/${uploadId}`;
}

export type CustodyHolder = 'CUSTOMER' | 'STORE' | 'JEWELER';

export function claimLockKey(claimId: string): string {
  return `memora:claim:${claimId.toLowerCase()}`;
}

export function isCustodyHolder(value: string): value is CustodyHolder {
  return value === 'CUSTOMER' || value === 'STORE' || value === 'JEWELER';
}

/** Who holds the ring: the target of the latest custody event, the customer before any. */
export function currentHolder(
  latestToHolderType: string | undefined,
): CustodyHolder {
  return latestToHolderType !== undefined && isCustodyHolder(latestToHolderType)
    ? latestToHolderType
    : 'CUSTOMER';
}

/** A claim work order still holds the ring: it is not cancelled and its attempt is unfinished. */
export const CLOSED_ATTEMPT_STATUSES = [
  'COMPLETED',
  'FAILED',
  'SCRAPPED',
  'CANCELLED',
] as const;

export function isOpenClaimWork(
  workOrderStatus: string,
  attemptStatus: string,
): boolean {
  return (
    workOrderStatus !== 'CANCELLED' &&
    !(CLOSED_ATTEMPT_STATUSES as readonly string[]).includes(attemptStatus)
  );
}

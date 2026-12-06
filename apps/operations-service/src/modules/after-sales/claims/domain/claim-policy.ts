import type {
  ClaimDecision,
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

/** Statuses the Manager may decide from. NEED_MORE_INFO only accepts REJECT. */
const DECIDABLE_CLAIM_STATUSES = [
  'TRIAGE_PENDING',
  'DECISION_PENDING',
  'INSPECTION_REQUIRED',
] as const;

export interface DecisionOutcome {
  readonly status: ClaimStatus;
  /** Set for WARRANTY, MAINTENANCE and RETURN: the type the Manager chose. */
  readonly claimType?: PhysicalClaimType;
}

/** The status a decision leads to (MF04 plan AFTER-008), or undefined when it is not allowed. */
export function decisionOutcome(
  status: string,
  decision: ClaimDecision,
): DecisionOutcome | undefined {
  if (status === 'NEED_MORE_INFO') {
    return decision === 'REJECT' ? { status: 'REJECTED' } : undefined;
  }
  if (!(DECIDABLE_CLAIM_STATUSES as readonly string[]).includes(status)) {
    return undefined;
  }
  switch (decision) {
    case 'REQUEST_INFO':
      return { status: 'NEED_MORE_INFO' };
    case 'REQUIRE_INSPECTION':
      return status === 'INSPECTION_REQUIRED'
        ? undefined
        : { status: 'INSPECTION_REQUIRED' };
    case 'REJECT':
      return { status: 'REJECTED' };
    case 'WARRANTY':
    case 'MAINTENANCE':
    case 'RETURN':
      return { status: 'RESOLUTION_IN_PROGRESS', claimType: decision };
  }
}

export const PLAN_PERIOD_LIMIT = 2;

export interface PlanPeriod {
  readonly startsAt: number;
  readonly endsAt: number;
}

/**
 * The 12-month plan period that contains `at`, counted from the plan start. Before the
 * start it is the first period (the plan is not usable yet).
 */
export function planPeriodAt(startsAt: number, at: number): PlanPeriod {
  let index = 0;
  while (addMonthsHcmc(startsAt, (index + 1) * 12) <= at) index += 1;
  return {
    startsAt: addMonthsHcmc(startsAt, index * 12),
    endsAt: addMonthsHcmc(startsAt, (index + 1) * 12),
  };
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

/**
 * The Store may receive the ring while the claim waits for inspection, or after the
 * Manager chose warranty or return (MF04 S05). Maintenance has no intake in phase 3.
 */
export function canReceiveRing(status: string, claimType: string): boolean {
  // A RETURN ring is received only after the Manager approved the return (RETURN_APPROVED
  // comes first, MF04 5.1), so RETURN_RECEIVED always follows the approval.
  return (
    (status === 'INSPECTION_REQUIRED' && claimType !== 'RETURN') ||
    (status === 'RESOLUTION_IN_PROGRESS' &&
      (claimType === 'WARRANTY' || claimType === 'RETURN'))
  );
}

export function intakeEventType(claimType: string): string {
  return claimType === 'RETURN' ? 'RETURN_RECEIVED' : 'INTAKE_RECEIVED';
}

/** Only STORE to JEWELER and JEWELER to STORE are custody transfers (MF04 5.2). */
export function isValidCustodyTransfer(
  from: CustodyHolder,
  to: 'STORE' | 'JEWELER',
): boolean {
  return (
    (from === 'STORE' && to === 'JEWELER') ||
    (from === 'JEWELER' && to === 'STORE')
  );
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

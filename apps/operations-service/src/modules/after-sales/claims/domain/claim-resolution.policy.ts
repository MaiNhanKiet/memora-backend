import {
  CLAIM_DECISIONS_WITH_TARGET_COMPLETION,
  CLAIM_TARGET_COMPLETION_MAX_DAYS,
  type ClaimResolutionDecision,
} from '@app/contracts';

export const DIRECT_RETURN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * MF04 5.1: a return is direct within 7 days of handover (measured at submission), otherwise it
 * needs an approved warranty resolution while the Store holds the ring.
 */
export function isReturnAllowed(input: {
  readonly handedOverAtMs: number;
  readonly submittedAtMs: number;
  readonly holder: string | undefined;
  readonly warrantyApproved: boolean;
}) {
  const elapsed = input.submittedAtMs - input.handedOverAtMs;
  if (!Number.isFinite(elapsed) || elapsed < 0) return false;
  return (
    elapsed <= DIRECT_RETURN_WINDOW_MS ||
    (input.holder === 'STORE' && input.warrantyApproved)
  );
}

export const FIXED_SERVICE_CODES = [
  'STANDARD_POLISHING',
  'RESIZE',
  'STONE_SETTING_REPAIR',
] as const;

export function isFixedService(code: string) {
  return FIXED_SERVICE_CODES.some((value) => value === code);
}

export function claimDecisionOutcome(decision: ClaimResolutionDecision) {
  switch (decision) {
    case 'REQUEST_MORE_INFO':
      return {
        status: 'NEED_MORE_INFO',
        processing: 'NEED_MORE_INFO',
        code: decision,
      };
    case 'REQUEST_INSPECTION':
      return {
        status: 'INSPECTION_REQUIRED',
        processing: 'WAITING_RING_INSPECTION',
        code: decision,
      };
    case 'APPROVE_WARRANTY':
      return {
        status: 'RESOLUTION_IN_PROGRESS',
        processing: 'WARRANTY_AUTHORIZED',
        code: 'WARRANTY_APPROVED',
        claimType: 'WARRANTY',
      };
    case 'APPROVE_PLAN_MAINTENANCE':
      return {
        status: 'RESOLUTION_IN_PROGRESS',
        processing: 'PLAN_AUTHORIZED',
        code: 'PLAN_MAINTENANCE_APPROVED',
        claimType: 'MAINTENANCE',
      };
    case 'APPROVE_PAID_MAINTENANCE':
      return {
        status: 'RESOLUTION_IN_PROGRESS',
        processing: 'WAITING_SERVICE_QUOTE',
        code: 'PAID_MAINTENANCE_APPROVED',
        claimType: 'MAINTENANCE',
      };
    case 'APPROVE_RETURN':
      return {
        status: 'RESOLUTION_IN_PROGRESS',
        processing: 'WAITING_RETURN_INTAKE',
        code: 'RETURN_APPROVED',
        claimType: 'RETURN',
      };
    case 'APPROVE_SERVICE_REFUND':
      return {
        status: 'RESOLUTION_IN_PROGRESS',
        processing: 'WAITING_SERVICE_QUOTE',
        code: 'SERVICE_REFUND_APPROVED',
      };
    case 'APPROVE_REWORK':
      return {
        status: 'RESOLUTION_IN_PROGRESS',
        processing: 'REWORK_AUTHORIZED',
        code: 'REWORK_APPROVED',
      };
    case 'APPROVE_REMAKE':
      return {
        status: 'RESOLUTION_IN_PROGRESS',
        processing: 'REMAKE_AUTHORIZED',
        code: 'REMAKE_APPROVED',
      };
    case 'APPROVE_SCRAP':
      return {
        status: 'RESOLUTION_IN_PROGRESS',
        processing: 'SCRAP_AUTHORIZED',
        code: 'SCRAP_APPROVED',
      };
    case 'REJECT':
      return { status: 'REJECTED', processing: 'REJECTED', code: decision };
    case 'CONFIRM_PROPOSAL':
      return undefined;
  }
}

/**
 * C5: what a decision does to the maintenance plan use of the claim. Plan approval reserves
 * one; a decision that continues the same service keeps it (no new quota check); a rejection
 * or a resolution that is not the plan releases it.
 */
export function planUseAfterDecision(
  decision: ClaimResolutionDecision,
): 'RESERVE' | 'KEEP' | 'RELEASE' {
  switch (decision) {
    case 'APPROVE_PLAN_MAINTENANCE':
      return 'RESERVE';
    case 'REQUEST_MORE_INFO':
    case 'REQUEST_INSPECTION':
    case 'APPROVE_REWORK':
    case 'APPROVE_REMAKE':
    case 'APPROVE_SCRAP':
    case 'CONFIRM_PROPOSAL':
      return 'KEEP';
    case 'APPROVE_WARRANTY':
    case 'APPROVE_PAID_MAINTENANCE':
    case 'APPROVE_RETURN':
    case 'APPROVE_SERVICE_REFUND':
    case 'REJECT':
      return 'RELEASE';
  }
}

/** Decisions that start work on the ring and therefore set the target completion (SLA COMPLETION). */
export function requiresTargetCompletion(decision: string): boolean {
  return (CLAIM_DECISIONS_WITH_TARGET_COMPLETION as readonly string[]).includes(
    decision,
  );
}

const ISO_DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * The target completion as a Date when `value` is an ISO-8601 date-time with an offset, later than
 * `now` and at most CLAIM_TARGET_COMPLETION_MAX_DAYS ahead; undefined otherwise.
 */
export function parseTargetCompletion(
  value: string | undefined,
  now: Date,
): Date | undefined {
  if (value === undefined || !ISO_DATE_TIME.test(value)) return undefined;
  const at = new Date(value);
  const time = at.getTime();
  if (Number.isNaN(time) || time <= now.getTime()) return undefined;
  const max = now.getTime() + CLAIM_TARGET_COMPLETION_MAX_DAYS * 86_400_000;
  return time > max ? undefined : at;
}

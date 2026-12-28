import { addHoChiMinhCalendarMonths } from '@app/common';
import type { PurchasedMaintenancePlan } from '@app/contracts';
import type {
  MaintenanceCoverage,
  MaintenanceUsage,
} from './maintenance.repository';

/** Stable 409 reason (C5): the plan cycle of the claim has no maintenance use left. */
export const MAINTENANCE_PLAN_QUOTA_EXHAUSTED =
  'MAINTENANCE_PLAN_QUOTA_EXHAUSTED';

export type MaintenanceCycle =
  | { readonly start: Date; readonly end: Date }
  | { readonly reason: 'PLAN_NOT_ACTIVE' | 'OUTSIDE_PLAN_PERIOD' };

/**
 * C5: the cycle of `periodMonths` (Ho Chi Minh City calendar) from the plan activation that
 * contains the claim submission, cut at the plan end. A claim belongs to the cycle of its
 * submission date even when the service crosses into the next cycle.
 */
export function maintenanceCycleAt(
  plan: PurchasedMaintenancePlan,
  periodMonths: number,
  submittedAt: Date,
): MaintenanceCycle {
  if (
    !plan.startsAt ||
    !plan.activatedAt ||
    ['PENDING', 'SUSPENDED', 'CANCELLED'].includes(plan.status)
  ) {
    return { reason: 'PLAN_NOT_ACTIVE' };
  }
  const startsAt = new Date(plan.startsAt);
  const endsAt = plan.endsAt ? new Date(plan.endsAt) : undefined;
  if (submittedAt < startsAt || (endsAt && submittedAt >= endsAt)) {
    return { reason: 'OUTSIDE_PLAN_PERIOD' };
  }
  let index = 0;
  let start = startsAt;
  let end = addHoChiMinhCalendarMonths(startsAt, periodMonths);
  while (end <= submittedAt) {
    index++;
    start = end;
    end = addHoChiMinhCalendarMonths(startsAt, (index + 1) * periodMonths);
  }
  return { start, end: endsAt && endsAt < end ? endsAt : end };
}

/**
 * C5: uses left in the cycle. Reserved (approved, not closed) and used (closed) claims both
 * count, capped by the plan total (`maxCompletedBenefits` for each cycle of `durationMonths`).
 */
export function remainingMaintenanceUses(
  coverage: MaintenanceCoverage,
  usage: MaintenanceUsage,
): number {
  const totalLimit = coverage.durationMonths
    ? coverage.maxCompletedBenefits *
      Math.ceil(coverage.durationMonths / coverage.periodMonths)
    : Infinity;
  return Math.max(
    0,
    Math.min(
      coverage.maxCompletedBenefits - usage.used - usage.reserved,
      totalLimit - usage.totalUsed - usage.totalReserved,
    ),
  );
}

/** No use is left, unless this claim already holds the reservation of its cycle. */
export function isMaintenanceQuotaExhausted(
  coverage: MaintenanceCoverage,
  usage: MaintenanceUsage,
): boolean {
  return !remainingMaintenanceUses(coverage, usage) && !usage.reservedForClaim;
}

/**
 * C3 (BA decision 10/12/2026): what the Manager is offered when a RETURN claim is refunded.
 * The ring maintenance plan (POLISHING_3Y) is always cancelled when the claim closes, but its price
 * is refunded only while no claim has consumed or currently holds a plan use. This is a suggestion:
 * the Manager may enter any amount up to `maximumRefundAmount` (the existing per-ring cap, which
 * only retains the plan price once a closed claim consumed a use).
 */
export interface ReturnRefundBreakdown {
  /** Ring price share of the locked Final Quote without the maintenance plan line. */
  readonly ringAmount: number;
  /** Price of the ring's MAINTENANCE_PLAN line in the locked Final Quote (0 when the ring has none). */
  readonly maintenancePlanAmount: number;
  /** True when the plan price is part of the suggestion: a plan exists and no use is used or reserved. */
  readonly maintenancePlanRefundable: boolean;
  /** True when a claim consumed or currently holds a plan use. */
  readonly maintenancePlanUsed: boolean;
}

export interface ReturnRefundSuggestion {
  readonly suggestedRefundAmount: number;
  readonly breakdown: ReturnRefundBreakdown;
}

export function suggestReturnRefund(input: {
  /** ReturnRefundLimit.maximumRefundAmount. */
  readonly maximumRefundAmount: number;
  readonly ringAmount: number;
  readonly maintenancePlanAmount: number;
  /** Ring-item refunds already requested or paid (PENDING and SUCCEEDED). */
  readonly alreadyRefunded: number;
  readonly planUsed: boolean;
  readonly planReserved: boolean;
}): ReturnRefundSuggestion {
  const maintenancePlanUsed = input.planUsed || input.planReserved;
  const maintenancePlanRefundable =
    input.maintenancePlanAmount > 0 && !maintenancePlanUsed;
  const wanted =
    input.ringAmount +
    (maintenancePlanRefundable ? input.maintenancePlanAmount : 0);
  return {
    suggestedRefundAmount: Math.max(
      0,
      Math.min(input.maximumRefundAmount, wanted - input.alreadyRefunded),
    ),
    breakdown: {
      ringAmount: input.ringAmount,
      maintenancePlanAmount: input.maintenancePlanAmount,
      maintenancePlanRefundable,
      maintenancePlanUsed,
    },
  };
}

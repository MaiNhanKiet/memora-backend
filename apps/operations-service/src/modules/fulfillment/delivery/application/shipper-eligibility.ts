import type {
  ShipperEligibility,
  ShipperEligibilityReason,
} from '@app/contracts';

/**
 * D-GAP-01: what the shipper app may try next on a PUBLISHED trip, from the same rules the writes
 * enforce (STAFF_RECEIVE in recordCustody, START_TRIP in actAsShipper). A hint only: every write
 * checks again under its lock.
 */
export interface StopBlockerFacts {
  readonly deliveryStatus?: string;
  readonly scanned: boolean;
  /** DISPATCH_EXCEPTION of this delivery on this trip not processed yet. */
  readonly dispatchOpen: boolean;
  /** HANDOVER_DAMAGE_EXCEPTION of the order not processed yet. */
  readonly handoverOpen: boolean;
}

function toEligibility(
  reasons: readonly ShipperEligibilityReason[],
): ShipperEligibility {
  const unique = [...new Set(reasons)];
  return { state: unique.length ? 'BLOCKED' : 'ALLOWED', reasons: unique };
}

/** STAFF_RECEIVE: released (READY_FOR_PICKUP), not scanned yet, no open exception. */
export function pickupEligibility(stop: StopBlockerFacts): ShipperEligibility {
  const reasons: ShipperEligibilityReason[] = [];
  if (stop.deliveryStatus === 'ASSIGNED') reasons.push('NOT_RELEASED');
  else if (stop.deliveryStatus !== 'READY_FOR_PICKUP') {
    reasons.push('DELIVERY_NOT_READY');
  }
  if (stop.scanned) reasons.push('ALREADY_RECEIVED');
  if (stop.dispatchOpen) reasons.push('DISPATCH_EXCEPTION_OPEN');
  if (stop.handoverOpen) reasons.push('HANDOVER_RECOVERY_OPEN');
  return toEligibility(reasons);
}

/** START_TRIP: the trip date is today (Vietnam), every package received, no open exception. */
export function startTripEligibility(
  isTripDate: boolean,
  stops: readonly StopBlockerFacts[],
): ShipperEligibility {
  const reasons: ShipperEligibilityReason[] = [];
  if (!isTripDate) reasons.push('NOT_TRIP_DATE');
  if (stops.length === 0) reasons.push('EMPTY_MANIFEST');
  if (stops.some(({ scanned }) => !scanned)) {
    reasons.push('PACKAGES_NOT_RECEIVED');
  }
  if (stops.some(({ dispatchOpen }) => dispatchOpen)) {
    reasons.push('DISPATCH_EXCEPTION_OPEN');
  }
  if (stops.some(({ handoverOpen }) => handoverOpen)) {
    reasons.push('HANDOVER_RECOVERY_OPEN');
  }
  return toEligibility(reasons);
}

/** Vietnam calendar date (UTC+7) of an instant, as the START_TRIP check computes it. */
export function vietnamDate(at: Date): string {
  return new Date(at.getTime() + 7 * 60 * 60_000).toISOString().slice(0, 10);
}

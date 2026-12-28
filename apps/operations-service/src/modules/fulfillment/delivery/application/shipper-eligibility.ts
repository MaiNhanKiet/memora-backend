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

/** DEL-BE-01: Operations facts behind VERIFY_RECIPIENT and COMPLETE_DELIVERY. */
export interface HandoverFacts {
  readonly tripStatus?: string;
  readonly deliveryStatus: string;
  readonly handedOver: boolean;
  /** The current SALE_DELIVERY QR session; absent when there is none. */
  readonly session?: {
    readonly status: string;
    readonly expiresAt: Date;
    readonly verifiedAt?: Date;
    readonly verifiedVia?: string;
    readonly verifiedByShipper: boolean;
  };
  /** The session's appointment is SCHEDULED on the delivery date. */
  readonly appointmentValid: boolean;
  readonly redeliveryFeeUnpaid: boolean;
  readonly dispatchOpen: boolean;
  readonly handoverOpen: boolean;
  readonly now: Date;
}

export interface HandoverChecks {
  readonly verify: readonly ShipperEligibilityReason[];
  readonly complete: readonly ShipperEligibilityReason[];
}

/**
 * The Operations part of the two handover checks (requireInTransit, the QR session update and
 * the 15-minute window). The Commerce part is added by `withOrderReadiness`.
 */
export function handoverChecks(
  facts: HandoverFacts,
  verificationWindowMs: number,
): HandoverChecks {
  const shared: ShipperEligibilityReason[] = [];
  if (facts.handedOver) shared.push('ALREADY_HANDED_OVER');
  if (facts.tripStatus !== 'IN_PROGRESS') shared.push('TRIP_NOT_IN_PROGRESS');
  if (facts.deliveryStatus !== 'OUT_FOR_DELIVERY' && !facts.handedOver) {
    shared.push('NOT_OUT_FOR_DELIVERY');
  }
  if (!facts.appointmentValid) shared.push('APPOINTMENT_NOT_VALID');
  if (facts.redeliveryFeeUnpaid) shared.push('REDELIVERY_FEE_UNPAID');
  if (facts.dispatchOpen) shared.push('DISPATCH_EXCEPTION_OPEN');
  if (facts.handoverOpen) shared.push('HANDOVER_RECOVERY_OPEN');

  const session = facts.session;
  const verify: ShipperEligibilityReason[] = [];
  const complete: ShipperEligibilityReason[] = [];
  if (!facts.handedOver) {
    if (
      !session ||
      !['CREATED', 'VERIFIED', 'EXPIRED'].includes(session.status)
    ) {
      verify.push('QR_SESSION_UNAVAILABLE');
      complete.push('QR_SESSION_UNAVAILABLE');
    } else if (session.status === 'VERIFIED') {
      const fresh =
        session.verifiedVia === 'QR' &&
        session.verifiedByShipper &&
        session.verifiedAt !== undefined &&
        session.verifiedAt.getTime() + verificationWindowMs >
          facts.now.getTime();
      // A verified session cannot be verified again; an old one needs a reissued QR.
      verify.push(fresh ? 'QR_ALREADY_VERIFIED' : 'QR_VERIFICATION_EXPIRED');
      if (!fresh) complete.push('QR_VERIFICATION_EXPIRED');
    } else if (session.status === 'EXPIRED' || session.expiresAt <= facts.now) {
      verify.push('QR_SESSION_EXPIRED');
      complete.push('QR_SESSION_EXPIRED');
    } else {
      complete.push('QR_VERIFICATION_REQUIRED');
    }
  }
  return { verify: [...shared, ...verify], complete: [...shared, ...complete] };
}

/** The Commerce facts requireEligible checks before VERIFY_RECIPIENT and COMPLETE_DELIVERY. */
export interface OrderReadinessFacts {
  readonly status: string;
  readonly fulfillmentMode: string;
  readonly pickupBlocked?: boolean;
  readonly finalConfirmationId?: string;
  readonly finalPaymentSatisfied: boolean;
  readonly invoiceIssued: boolean;
  readonly items?: readonly unknown[];
}

/**
 * Adds the order checks. `order` undefined means Commerce could not be read: never ALLOWED;
 * UNKNOWN when nothing else blocks, BLOCKED (with ORDER_STATUS_UNKNOWN) otherwise.
 */
export function withOrderReadiness(
  reasons: readonly ShipperEligibilityReason[],
  order: OrderReadinessFacts | undefined,
  needsItems: boolean,
): ShipperEligibility {
  if (!order) {
    return reasons.length
      ? toEligibility([...reasons, 'ORDER_STATUS_UNKNOWN'])
      : { state: 'UNKNOWN', reasons: ['ORDER_STATUS_UNKNOWN'] };
  }
  const ready =
    order.fulfillmentMode === 'DELIVERY' &&
    !order.pickupBlocked &&
    Boolean(order.finalConfirmationId) &&
    order.status === 'READY_FOR_HANDOVER' &&
    order.finalPaymentSatisfied &&
    order.invoiceIssued &&
    (!needsItems || Boolean(order.items?.length));
  return toEligibility(
    ready || reasons.includes('ALREADY_HANDED_OVER')
      ? reasons
      : [...reasons, 'ORDER_NOT_READY'],
  );
}

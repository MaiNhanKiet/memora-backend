import {
  handoverChecks,
  withOrderReadiness,
  pickupEligibility,
  startTripEligibility,
  vietnamDate,
  type StopBlockerFacts,
} from './shipper-eligibility';

const ready: StopBlockerFacts = {
  deliveryStatus: 'READY_FOR_PICKUP',
  scanned: false,
  dispatchOpen: false,
  handoverOpen: false,
};

describe('D-GAP-01 pickup eligibility', () => {
  it('allows a released package not received yet', () => {
    expect(pickupEligibility(ready)).toEqual({ state: 'ALLOWED', reasons: [] });
  });

  it('reports every blocking reason', () => {
    expect(pickupEligibility({ ...ready, deliveryStatus: 'ASSIGNED' })).toEqual(
      { state: 'BLOCKED', reasons: ['NOT_RELEASED'] },
    );
    expect(
      pickupEligibility({
        deliveryStatus: 'OUT_FOR_DELIVERY',
        scanned: true,
        dispatchOpen: true,
        handoverOpen: true,
      }).reasons,
    ).toEqual([
      'DELIVERY_NOT_READY',
      'ALREADY_RECEIVED',
      'DISPATCH_EXCEPTION_OPEN',
      'HANDOVER_RECOVERY_OPEN',
    ]);
  });
});

describe('D-GAP-01 start trip eligibility', () => {
  const received = { ...ready, scanned: true };

  it('allows the trip date with every package received', () => {
    expect(startTripEligibility(true, [received, received])).toEqual({
      state: 'ALLOWED',
      reasons: [],
    });
  });

  it('blocks another date, an empty manifest and missing packages', () => {
    expect(startTripEligibility(false, []).reasons).toEqual([
      'NOT_TRIP_DATE',
      'EMPTY_MANIFEST',
    ]);
    expect(
      startTripEligibility(true, [
        received,
        ready,
        { ...received, dispatchOpen: true },
        { ...received, handoverOpen: true },
        { ...received, handoverOpen: true },
      ]).reasons,
    ).toEqual([
      'PACKAGES_NOT_RECEIVED',
      'DISPATCH_EXCEPTION_OPEN',
      'HANDOVER_RECOVERY_OPEN',
    ]);
  });

  it('uses the Vietnam calendar date', () => {
    expect(vietnamDate(new Date('2026-12-10T17:00:00.000Z'))).toBe(
      '2026-12-11',
    );
    expect(vietnamDate(new Date('2026-12-10T16:59:59.000Z'))).toBe(
      '2026-12-10',
    );
  });
});

describe('DEL-BE-01 handover checks', () => {
  const NOW = new Date('2026-12-11T03:00:00.000Z');
  const WINDOW = 15 * 60_000;
  const base = {
    tripStatus: 'IN_PROGRESS',
    deliveryStatus: 'OUT_FOR_DELIVERY',
    handedOver: false,
    appointmentValid: true,
    redeliveryFeeUnpaid: false,
    dispatchOpen: false,
    handoverOpen: false,
    now: NOW,
  };
  const session = (patch: Record<string, unknown>) => ({
    status: 'CREATED',
    expiresAt: new Date('2026-12-11T10:00:00.000Z'),
    verifiedByShipper: false,
    ...patch,
  });

  it('a fresh QR session allows the scan and asks for it before completing', () => {
    expect(handoverChecks({ ...base, session: session({}) }, WINDOW)).toEqual({
      verify: [],
      complete: ['QR_VERIFICATION_REQUIRED'],
    });
  });

  it('a recent verification allows completing only', () => {
    const verified = session({
      status: 'VERIFIED',
      verifiedVia: 'QR',
      verifiedByShipper: true,
      verifiedAt: new Date('2026-12-11T02:50:00.000Z'),
    });
    expect(handoverChecks({ ...base, session: verified }, WINDOW)).toEqual({
      verify: ['QR_ALREADY_VERIFIED'],
      complete: [],
    });
  });

  it('an old verification or an expired session needs a reissued QR', () => {
    const stale = session({
      status: 'VERIFIED',
      verifiedVia: 'QR',
      verifiedByShipper: true,
      verifiedAt: new Date('2026-12-11T02:40:00.000Z'),
    });
    expect(handoverChecks({ ...base, session: stale }, WINDOW)).toEqual({
      verify: ['QR_VERIFICATION_EXPIRED'],
      complete: ['QR_VERIFICATION_EXPIRED'],
    });
    const expired = session({
      expiresAt: new Date('2026-12-11T02:00:00.000Z'),
    });
    expect(handoverChecks({ ...base, session: expired }, WINDOW)).toEqual({
      verify: ['QR_SESSION_EXPIRED'],
      complete: ['QR_SESSION_EXPIRED'],
    });
  });

  it('reports every Operations blocker at once', () => {
    const result = handoverChecks(
      {
        ...base,
        tripStatus: 'PUBLISHED',
        deliveryStatus: 'READY_FOR_PICKUP',
        appointmentValid: false,
        redeliveryFeeUnpaid: true,
        dispatchOpen: true,
        handoverOpen: true,
      },
      WINDOW,
    );
    expect(result.verify).toEqual([
      'TRIP_NOT_IN_PROGRESS',
      'NOT_OUT_FOR_DELIVERY',
      'APPOINTMENT_NOT_VALID',
      'REDELIVERY_FEE_UNPAID',
      'DISPATCH_EXCEPTION_OPEN',
      'HANDOVER_RECOVERY_OPEN',
      'QR_SESSION_UNAVAILABLE',
    ]);
  });

  it('a handed-over delivery only says so', () => {
    expect(
      withOrderReadiness(
        handoverChecks(
          { ...base, deliveryStatus: 'DELIVERED', handedOver: true },
          WINDOW,
        ).verify,
        undefined,
        false,
      ),
    ).toEqual({
      state: 'BLOCKED',
      reasons: ['ALREADY_HANDED_OVER', 'ORDER_STATUS_UNKNOWN'],
    });
  });
});

import {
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

import {
  canCompleteDelivery,
  isTripOverdue,
  redeliveryFeeState,
  shipperHistoryRange,
  tripReconciliation,
  verificationExpiresAt,
} from './shipper-read-rules';

describe('Plan C shipper read rules', () => {
  describe('D-S7/S8 trip reconciliation', () => {
    it('counts delivered, returned-with-receipt and pending stops', () => {
      expect(
        tripReconciliation('IN_PROGRESS', [
          {
            deliveryStatus: 'DELIVERED',
            hasHandoverRecord: true,
            returnReceivedOnTrip: false,
          },
          {
            deliveryStatus: 'RETURNED_TO_STORE',
            hasHandoverRecord: false,
            returnReceivedOnTrip: true,
          },
          // Returned, but the only receipt belongs to an earlier trip.
          {
            deliveryStatus: 'RETURNED_TO_STORE',
            hasHandoverRecord: false,
            returnReceivedOnTrip: false,
          },
          {
            deliveryStatus: 'DELIVERED',
            hasHandoverRecord: false,
            returnReceivedOnTrip: false,
          },
        ]),
      ).toEqual({
        deliveredCount: 1,
        returnedReceivedCount: 1,
        pendingCount: 2,
        closeReady: false,
      });
    });

    it('is close-ready only for an open trip with stops and nothing pending', () => {
      const done = [
        {
          deliveryStatus: 'DELIVERED',
          hasHandoverRecord: true,
          returnReceivedOnTrip: false,
        },
      ];
      expect(tripReconciliation('PUBLISHED', done).closeReady).toBe(true);
      expect(tripReconciliation('IN_PROGRESS', done).closeReady).toBe(true);
      expect(tripReconciliation('CLOSED', done).closeReady).toBe(false);
      expect(tripReconciliation('IN_PROGRESS', []).closeReady).toBe(false);
    });
  });

  it('D-OPEN: only an unfinished trip dated before today is overdue', () => {
    expect(isTripOverdue('IN_PROGRESS', '2026-12-09', '2026-12-10')).toBe(true);
    expect(isTripOverdue('PUBLISHED', '2026-12-09', '2026-12-10')).toBe(true);
    expect(isTripOverdue('IN_PROGRESS', '2026-12-10', '2026-12-10')).toBe(
      false,
    );
    expect(isTripOverdue('CLOSED', '2026-12-09', '2026-12-10')).toBe(false);
  });

  it('D-S6: redelivery fee state never needs the amount on the wire', () => {
    expect(
      redeliveryFeeState({
        attemptNo: 1,
        amountDue: 50_000,
        paidInTime: false,
      }),
    ).toBeUndefined();
    expect(
      redeliveryFeeState({ attemptNo: 2, amountDue: 0, paidInTime: false }),
    ).toBe('FREE');
    expect(
      redeliveryFeeState({ attemptNo: 2, amountDue: 50_000, paidInTime: true }),
    ).toBe('PAID');
    expect(
      redeliveryFeeState({
        attemptNo: 3,
        amountDue: 50_000,
        paidInTime: false,
      }),
    ).toBe('UNPAID');
  });

  describe('D-QR canComplete', () => {
    const verifiedAt = new Date('2026-12-10T03:00:00.000Z');
    const base = {
      sessionStatus: 'VERIFIED',
      verifiedAt,
      verifiedVia: 'QR',
      verifiedByShipper: true,
      deliveryStatus: 'OUT_FOR_DELIVERY',
      tripStatus: 'IN_PROGRESS',
      hasHandoverRecord: false,
      redeliveryFee: undefined,
    } as const;

    it('is true inside the 15-minute window after the scan', () => {
      expect(verificationExpiresAt(verifiedAt).toISOString()).toBe(
        '2026-12-10T03:15:00.000Z',
      );
      expect(
        canCompleteDelivery({
          ...base,
          now: new Date('2026-12-10T03:14:59.000Z'),
        }),
      ).toBe(true);
    });

    it('is false once the scan is older than 15 minutes', () => {
      expect(
        canCompleteDelivery({
          ...base,
          now: new Date('2026-12-10T03:15:00.000Z'),
        }),
      ).toBe(false);
    });

    it('is false for another verifier, an unpaid fee or a trip not in progress', () => {
      const now = new Date('2026-12-10T03:05:00.000Z');
      expect(
        canCompleteDelivery({ ...base, verifiedByShipper: false, now }),
      ).toBe(false);
      expect(
        canCompleteDelivery({ ...base, redeliveryFee: 'UNPAID', now }),
      ).toBe(false);
      expect(canCompleteDelivery({ ...base, tripStatus: 'CLOSED', now })).toBe(
        false,
      );
      expect(
        canCompleteDelivery({ ...base, hasHandoverRecord: true, now }),
      ).toBe(false);
    });
  });

  describe('D-R3 history range', () => {
    // 2026-12-10 01:00 in Vietnam.
    const now = new Date('2026-12-09T18:00:00.000Z');

    it('defaults to the last 30 days up to today (Vietnam dates)', () => {
      expect(shipperHistoryRange(undefined, undefined, now)).toEqual({
        from: '2026-11-10',
        to: '2026-12-10',
      });
    });

    it('refuses more than 30 days back, the future and reversed ranges', () => {
      expect(shipperHistoryRange('2026-11-09', undefined, now)).toBeUndefined();
      expect(shipperHistoryRange(undefined, '2026-12-11', now)).toBeUndefined();
      expect(
        shipperHistoryRange('2026-12-05', '2026-12-01', now),
      ).toBeUndefined();
      expect(shipperHistoryRange('2026-02-30', undefined, now)).toBeUndefined();
    });
  });
});

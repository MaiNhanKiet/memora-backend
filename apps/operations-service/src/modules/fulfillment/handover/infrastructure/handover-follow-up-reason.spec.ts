import { pickupFallbackReason } from './handover-follow-up.worker';

describe('B1 pickupFallbackReason', () => {
  it('sends the decline reason for the 04b decline limit', () => {
    expect(pickupFallbackReason('DECLINE_LIMIT')).toBe(
      'DELIVERY_DECLINES_EXHAUSTED',
    );
  });

  it('sends the attempts reason for the B10 failed-attempt limit', () => {
    expect(pickupFallbackReason(null)).toBe('DELIVERY_ATTEMPTS_EXHAUSTED');
    expect(pickupFallbackReason(undefined)).toBe('DELIVERY_ATTEMPTS_EXHAUSTED');
  });
});

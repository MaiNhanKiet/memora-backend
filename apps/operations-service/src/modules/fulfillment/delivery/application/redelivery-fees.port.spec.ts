import { redeliveryReasonOf } from './redelivery-fees.port';

describe('pricing rules: redelivery reason', () => {
  it('matches the adjustment_reason the repository records', () => {
    expect(redeliveryReasonOf({ customerAtFault: true })).toBe(
      'CUSTOMER_AT_FAULT',
    );
    expect(redeliveryReasonOf({ customerAtFault: false })).toBe(
      'NO_CUSTOMER_FAULT',
    );
    expect(
      redeliveryReasonOf({ customerAtFault: false, confirmMemoraFault: true }),
    ).toBe('MEMORA_FAULT');
    // A rejected MEMORA-fault claim is priced by the customer-fault answer.
    expect(
      redeliveryReasonOf({ customerAtFault: true, confirmMemoraFault: false }),
    ).toBe('CUSTOMER_AT_FAULT');
  });
});

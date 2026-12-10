import { suggestReturnRefund } from './return-refund-suggestion';

const base = {
  maximumRefundAmount: 5_500_000,
  ringAmount: 5_000_000,
  maintenancePlanAmount: 500_000,
  alreadyRefunded: 0,
  planUsed: false,
  planReserved: false,
};

describe('C3 return refund suggestion', () => {
  it('includes the plan price when no plan use is used or reserved', () => {
    expect(suggestReturnRefund(base)).toEqual({
      suggestedRefundAmount: 5_500_000,
      breakdown: {
        ringAmount: 5_000_000,
        maintenancePlanAmount: 500_000,
        maintenancePlanRefundable: true,
        maintenancePlanUsed: false,
      },
    });
  });

  it('excludes the plan price when a closed claim used a plan use', () => {
    const result = suggestReturnRefund({
      ...base,
      maximumRefundAmount: 5_000_000,
      planUsed: true,
    });
    expect(result.suggestedRefundAmount).toBe(5_000_000);
    expect(result.breakdown).toMatchObject({
      maintenancePlanRefundable: false,
      maintenancePlanUsed: true,
    });
  });

  it('excludes the plan price when an open claim holds a plan use, even though the cap still allows it', () => {
    const result = suggestReturnRefund({ ...base, planReserved: true });
    expect(result.suggestedRefundAmount).toBe(5_000_000);
    expect(result.suggestedRefundAmount).toBeLessThan(base.maximumRefundAmount);
    expect(result.breakdown.maintenancePlanUsed).toBe(true);
    expect(result.breakdown.maintenancePlanRefundable).toBe(false);
  });

  it('suggests the ring amount only when the ring has no plan', () => {
    const result = suggestReturnRefund({
      ...base,
      maximumRefundAmount: 5_000_000,
      maintenancePlanAmount: 0,
    });
    expect(result.suggestedRefundAmount).toBe(5_000_000);
    expect(result.breakdown).toMatchObject({
      maintenancePlanAmount: 0,
      maintenancePlanRefundable: false,
      maintenancePlanUsed: false,
    });
  });

  it('never exceeds the cap and subtracts what was already refunded', () => {
    expect(
      suggestReturnRefund({ ...base, maximumRefundAmount: 1_000_000 })
        .suggestedRefundAmount,
    ).toBe(1_000_000);
    expect(
      suggestReturnRefund({
        ...base,
        planReserved: true,
        alreadyRefunded: 5_000_000,
        maximumRefundAmount: 500_000,
      }).suggestedRefundAmount,
    ).toBe(0);
  });
});

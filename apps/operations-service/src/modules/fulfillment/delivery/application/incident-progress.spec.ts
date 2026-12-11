import { incidentProgress } from './incident-progress';

const at = (time: string) => new Date(`2026-12-11T${time}:00.000Z`);

describe('DEL-BE-02 incident progress', () => {
  it('an open dispatch exception asks the shipper to wait; an open incident asks nothing', () => {
    expect(
      incidentProgress({
        type: 'DISPATCH_EXCEPTION',
        returns: [],
        receipts: new Map(),
      }),
    ).toEqual({ status: 'OPEN', nextAction: 'WAIT_FOR_OPERATIONS' });
    expect(
      incidentProgress({
        type: 'REPORT_INCIDENT',
        returns: [],
        receipts: new Map(),
      }),
    ).toEqual({ status: 'OPEN' });
  });

  it('a decided return lists what is still to bring back, then ends at the Store receipt', () => {
    const returns = [
      { deliveryId: 'a', at: at('02:00') },
      { deliveryId: 'b', at: at('02:00') },
    ];
    expect(
      incidentProgress({
        type: 'REPORT_INCIDENT',
        returns,
        receipts: new Map([['a', at('03:00')]]),
      }),
    ).toEqual({
      status: 'RETURN_DECIDED',
      nextAction: 'RETURN_TO_STORE',
      decidedAt: at('02:00').toISOString(),
      affectedDeliveryIds: ['a', 'b'],
      pendingReturnDeliveryIds: ['b'],
    });
    expect(
      incidentProgress({
        type: 'REPORT_INCIDENT',
        returns,
        receipts: new Map([
          ['a', at('03:00')],
          ['b', at('04:00')],
        ]),
      }),
    ).toMatchObject({
      status: 'RETURNED',
      resolvedAt: at('04:00').toISOString(),
      pendingReturnDeliveryIds: [],
    });
  });

  it('a processed dispatch exception without a return is cleared', () => {
    expect(
      incidentProgress({
        type: 'DISPATCH_EXCEPTION',
        processedAt: at('05:00'),
        returns: [],
        receipts: new Map(),
      }),
    ).toEqual({ status: 'CLEARED', resolvedAt: at('05:00').toISOString() });
  });
});

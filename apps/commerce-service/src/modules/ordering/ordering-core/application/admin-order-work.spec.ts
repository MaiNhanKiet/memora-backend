import { adminOrderWork } from './admin-order-work';

const base = {
  status: 'AWAITING_P1',
  cancellationOpen: false,
  createdAt: new Date('2026-12-10T00:00:00.000Z'),
  paidAmount: 0,
  currentQuote: { totalAmount: 1000000 },
};

describe('order-list-actions: next action, deadline and due amount', () => {
  it('follows the queue priority', () => {
    expect(
      adminOrderWork({
        ...base,
        cancellationOpen: true,
        attentionReason: 'STOCK_UNAVAILABLE',
      }).nextAction,
    ).toBe('DECIDE_CANCELLATION');
    // confirm-refund-queue: after an open cancellation, before the production queues.
    expect(
      adminOrderWork({
        ...base,
        status: 'CANCELLED',
        refundAwaitingConfirmation: true,
        attentionReason: 'STOCK_UNAVAILABLE',
      }).nextAction,
    ).toBe('CONFIRM_REFUND');
    expect(
      adminOrderWork({
        ...base,
        cancellationOpen: true,
        refundAwaitingConfirmation: true,
      }).nextAction,
    ).toBe('DECIDE_CANCELLATION');
    expect(
      adminOrderWork({ ...base, attentionReason: 'STOCK_UNAVAILABLE' })
        .nextAction,
    ).toBe('RESOLVE_PRODUCTION');
    expect(
      adminOrderWork({ ...base, attentionReason: 'P1_PAID_LATE' }).nextAction,
    ).toBe('RECONCILE_PAYMENT');
    expect(
      adminOrderWork({ ...base, status: 'PENDING_FINAL_QUOTE' }).nextAction,
    ).toBe('CREATE_FINAL_QUOTE');
    expect(adminOrderWork(base).nextAction).toBe('NONE_WAITING_CUSTOMER');
    expect(
      adminOrderWork({ ...base, status: 'IN_PRODUCTION' }).nextAction,
    ).toBe('NONE_IN_PRODUCTION');
    expect(adminOrderWork({ ...base, status: 'COMPLETED' }).nextAction).toBe(
      'NONE',
    );
  });

  it('gives the P1 window and the Final Quote expiry', () => {
    expect(adminOrderWork(base).nextDeadline).toEqual({
      kind: 'P1_DUE',
      at: '2026-12-11T00:00:00.000Z',
    });
    const accepted = new Date('2026-12-10T06:00:00.000Z');
    expect(
      adminOrderWork({
        ...base,
        currentQuote: { totalAmount: 1, acceptedAt: accepted },
      }).nextDeadline?.at,
    ).toBe('2026-12-11T06:00:00.000Z');
    const validUntil = new Date('2026-12-20T00:00:00.000Z');
    expect(
      adminOrderWork({
        ...base,
        status: 'AWAITING_FINAL_CONFIRMATION',
        currentQuote: { totalAmount: 1, validUntil },
      }).nextDeadline,
    ).toEqual({ kind: 'FINAL_QUOTE_EXPIRES', at: validUntil.toISOString() });
    expect(
      adminOrderWork({ ...base, status: 'IN_PRODUCTION' }).nextDeadline,
    ).toBeUndefined();
  });

  it('due = quote total - paid, never below 0, 0 once cancelled', () => {
    expect(adminOrderWork({ ...base, paidAmount: 300000 }).dueAmount).toBe(
      700000,
    );
    expect(adminOrderWork({ ...base, paidAmount: 2000000 }).dueAmount).toBe(0);
    expect(adminOrderWork({ ...base, status: 'CANCELLED' }).dueAmount).toBe(0);
  });
});

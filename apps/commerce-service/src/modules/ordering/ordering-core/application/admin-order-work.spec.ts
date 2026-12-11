import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { adminOrderWork } from './admin-order-work';
import { paymentSummaryRange, summarizePayments } from './payment-summary';
import { RefundPayoutUseCases } from './refund-payout.use-cases';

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

// receipts-summary: Manager dashboard totals (pure bucketing of the per-day SQL rows).
describe('receipts-summary', () => {
  const row = (
    day: string,
    amount: number,
    extra: Partial<{
      transactionType: string;
      stage: string;
      afterSales: boolean;
      count: number;
    }> = {},
  ) => ({
    day,
    transactionType: 'PAYMENT',
    stage: 'DEPOSIT_P1',
    afterSales: false,
    count: 1,
    amount,
    ...extra,
  });

  it('turns an inclusive Vietnam date range into UTC bounds', () => {
    const range = paymentSummaryRange('2026-12-01', '2026-12-31', 'week');
    expect(range.startUtc.toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(range.endUtc.toISOString()).toBe('2026-12-31T17:00:00.000Z');
  });

  it('rejects a bad range or group', () => {
    for (const [from, to, group] of [
      ['2026-12-31', '2026-12-01', 'day'],
      ['2026-02-30', '2026-03-01', 'day'],
      ['2026-01-01', '2027-01-02', 'month'],
      ['2026-12-01', '2026-12-02', 'year'],
    ])
      expect(() => paymentSummaryRange(from, to, group)).toThrow(
        BadRequestException,
      );
  });

  it('sums received, refunded, net, stages and after-sales, with ISO-week buckets clipped to the range', () => {
    const summary = summarizePayments(
      [
        row('2026-12-01', 300000),
        row('2026-12-03', 500000, { stage: 'FINAL_P3', count: 2 }),
        row('2026-12-08', 100000, { transactionType: 'REFUND' }),
        row('2026-12-09', 2000, { stage: 'SERVICE_FEE', afterSales: true }),
        row('2026-11-30', 999999),
      ],
      { from: '2026-12-01', to: '2026-12-10', groupBy: 'week' },
    );
    expect(summary.totals).toMatchObject({
      received: 802000,
      refunded: 100000,
      net: 702000,
      transactions: 5,
      afterSales: 2000,
    });
    expect(summary.totals.byStage).toEqual(
      expect.arrayContaining([
        { stage: 'DEPOSIT_P1', amount: 300000 },
        { stage: 'FINAL_P3', amount: 500000 },
        { stage: 'SERVICE_FEE', amount: 2000 },
        { stage: 'MILESTONE_P2', amount: 0 },
      ]),
    );
    expect(summary.buckets).toEqual([
      {
        start: '2026-12-01',
        end: '2026-12-06',
        received: 800000,
        refunded: 0,
        net: 800000,
        transactions: 3,
      },
      {
        start: '2026-12-07',
        end: '2026-12-10',
        received: 2000,
        refunded: 100000,
        net: -98000,
        transactions: 2,
      },
    ]);
  });

  it('lists every day and month bucket, empty ones with 0', () => {
    expect(
      summarizePayments([], {
        from: '2026-12-30',
        to: '2027-01-01',
        groupBy: 'day',
      }).buckets?.map((bucket) => bucket.start),
    ).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(
      summarizePayments([], {
        from: '2026-11-15',
        to: '2026-12-10',
        groupBy: 'month',
      }).buckets,
    ).toEqual([
      {
        start: '2026-11-15',
        end: '2026-11-30',
        received: 0,
        refunded: 0,
        net: 0,
        transactions: 0,
      },
      {
        start: '2026-12-01',
        end: '2026-12-10',
        received: 0,
        refunded: 0,
        net: 0,
        transactions: 0,
      },
    ]);
  });
});

// payout-wallet-and-reconcile (2026-12-11): read-only wallet and payout list.
describe('payout wallet and payouts to reconcile', () => {
  const actor = {
    kind: 'USER',
    userId: '11111111-1111-4111-8111-111111111111',
  };
  const record = (id: string, status: string) => ({
    id,
    refundTransactionId: 'r-' + id,
    refundStatus: 'PENDING',
    sourceTransactionId: 's',
    referenceId: 'mr_' + id,
    idempotencyKey: 'k',
    requestFingerprint: 'f',
    amount: 16080,
    currency: 'VND',
    toBin: '970422',
    accountLast4: '6789',
    lookupVerified: true,
    status,
    requestedByUserId: 'm',
    checkAttempts: 0,
    createdAt: new Date('2026-12-11T01:00:00.000Z'),
    updatedAt: new Date('2026-12-11T01:05:00.000Z'),
    orderId: 'o-' + id,
  });
  function setup(gateway: Record<string, unknown>) {
    const repository = {
      listPayouts: jest.fn().mockResolvedValue({
        items: [record('p1', 'UNKNOWN')],
        total: 1,
      }),
      countPayouts: jest.fn().mockResolvedValue(3),
    };
    const banks = {
      getBanks: jest
        .fn()
        .mockResolvedValue([
          { bin: '970422', name: 'Quân đội', shortName: 'MB Bank' },
        ]),
    };
    const useCases = new RefundPayoutUseCases(
      repository as never,
      gateway as never,
      banks,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    return { useCases, repository };
  }

  it('reads the balance with the holder and last 4 digits only', async () => {
    const { useCases } = setup({
      configured: true,
      enabled: true,
      balance: jest.fn().mockResolvedValue({
        balance: 1250000,
        currency: 'VND',
        accountName: 'CONG TY MEMORA',
        accountLast4: '1234',
      }),
    });
    await expect(useCases.walletBalance({ actor })).resolves.toMatchObject({
      configured: true,
      enabled: true,
      balance: 1250000,
      accountName: 'CONG TY MEMORA',
      accountLast4: '1234',
    });
  });

  it('answers configured false without calling PayOS, and 503 when PayOS fails', async () => {
    const balance = jest.fn();
    const off = setup({ configured: false, enabled: false, balance });
    const result = await off.useCases.walletBalance({ actor });
    expect(result).toMatchObject({ configured: false, enabled: false });
    expect(result).not.toHaveProperty('balance');
    expect(balance).not.toHaveBeenCalled();
    const down = setup({
      configured: true,
      enabled: true,
      balance: jest.fn().mockRejectedValue(new Error('timeout')),
    });
    await expect(down.useCases.walletBalance({ actor })).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('lists the unresolved payouts by default, oldest first, with the badge count and bank name', async () => {
    const { useCases, repository } = setup({ configured: true, enabled: true });
    const page = await useCases.listPayouts({
      actor,
      page: 1,
      limit: 20,
    });
    expect(repository.listPayouts).toHaveBeenCalledWith(
      ['SUBMITTING', 'PROCESSING', 'UNKNOWN'],
      0,
      20,
    );
    expect(page).toMatchObject({ total: 1, unresolvedCount: 3 });
    expect(page.items?.[0]).toMatchObject({
      payoutId: 'p1',
      status: 'UNKNOWN',
      orderId: 'o-p1',
      bankName: 'MB Bank',
      accountLast4: '6789',
    });
  });

  it('rejects an unknown status or a limit over 50', async () => {
    const { useCases } = setup({ configured: true, enabled: true });
    await expect(
      useCases.listPayouts({
        actor,
        statuses: ['PAID'],
        page: 1,
        limit: 20,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      useCases.listPayouts({ actor, page: 1, limit: 51 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

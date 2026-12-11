import {
  BadRequestException as PayoutBadRequest,
  ServiceUnavailableException,
} from '@nestjs/common';
import { adminOrderWork } from './admin-order-work';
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
    ).rejects.toBeInstanceOf(PayoutBadRequest);
    await expect(
      useCases.listPayouts({ actor, page: 1, limit: 51 }),
    ).rejects.toBeInstanceOf(PayoutBadRequest);
  });
});

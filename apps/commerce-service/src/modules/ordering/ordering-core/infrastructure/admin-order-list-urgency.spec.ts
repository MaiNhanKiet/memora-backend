import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { PrismaOrderingOrdersDelegate } from './prisma-ordering-orders.delegate';

function row(id: string) {
  return {
    id,
    order_no: id,
    status: 'AWAITING_P1',
    source_plan_mode: 'N/A',
    owner_customer_identity_id: 'c',
    recipient_name: null,
    recipient_phone: null,
    recipient_email: null,
    fulfillment_mode: 'DELIVERY',
    payment_attention_reason: null,
    created_at: new Date('2026-12-10T00:00:00.000Z'),
    updated_at: new Date('2026-12-10T00:00:00.000Z'),
    _count: { ring_items: 1 },
    quotes_orders_current_quote_idToquotes: null,
    order_cancellation_requests: [],
  };
}

describe('order-list-actions: sort=urgency pages across the work buckets', () => {
  it('fills a page from the first non-empty buckets in priority order', async () => {
    // Buckets: cancellation 1, refund 0, production 0, payment 2, final quote 0, others 5.
    const counts = [1, 0, 0, 2, 0, 5];
    // The delegate only reads non-empty buckets, in order: 0, 3, 5.
    const nonEmpty = [0, 3, 5];
    let read = 0;
    const findMany = jest.fn(
      ({ skip, take }: { skip: number; take: number }) => {
        const bucket = nonEmpty[read++];
        const size = Math.max(Math.min(take, counts[bucket] - skip), 0);
        return Promise.resolve(
          Array.from({ length: size }, (_, i) => row(`b${bucket}-${skip + i}`)),
        );
      },
    );
    let call = 0;
    const prisma = {
      orders: {
        count: jest.fn(() => Promise.resolve(counts[call++])),
        findMany,
      },
      payment_transactions: {
        groupBy: jest.fn().mockResolvedValue([]),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const delegate = new PrismaOrderingOrdersDelegate(
      prisma as unknown as LegacyPrismaService,
    );
    const page = await delegate.listAdminOrders({
      page: 1,
      limit: 2,
      sort: 'urgency',
    });
    expect(page.total).toBe(8);
    expect(page.items.map(({ id }) => id)).toEqual(['b0-0', 'b3-0']);
    // Page 1 = the cancellation order, then the first payment order.
    expect(findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ skip: 0, take: 2 }),
    );
    expect(findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ skip: 0, take: 1 }),
    );
  });

  it('keeps orders without an attention reason in the later buckets (null-safe)', async () => {
    const count = jest.fn().mockResolvedValue(0);
    const prisma = {
      orders: { count, findMany: jest.fn().mockResolvedValue([]) },
      payment_transactions: { groupBy: jest.fn().mockResolvedValue([]) },
    };
    await new PrismaOrderingOrdersDelegate(
      prisma as unknown as LegacyPrismaService,
    ).listAdminOrders({ sort: 'urgency' });
    // The "rest" bucket: excluded from the reason buckets also when the reason is NULL.
    const rest = JSON.stringify(count.mock.calls[5]);
    expect(rest).toContain('{"payment_attention_reason":null}');
    expect(rest).not.toContain('"NOT"');
  });

  it('confirm-refund-queue: ranks CONFIRM_REFUND right after DECIDE_CANCELLATION', async () => {
    const count = jest.fn().mockResolvedValue(0);
    const prisma = {
      orders: { count, findMany: jest.fn().mockResolvedValue([]) },
      payment_transactions: { groupBy: jest.fn().mockResolvedValue([]) },
    };
    await new PrismaOrderingOrdersDelegate(
      prisma as unknown as LegacyPrismaService,
    ).listAdminOrders({ sort: 'urgency' });
    const refundBucket = JSON.stringify(count.mock.calls[1]);
    expect(refundBucket).toContain('"REFUND_PENDING"');
    expect(refundBucket).toContain('"settlement","requestId"');
    expect(refundBucket).toContain('"claim_id":null');
    // Later buckets exclude it without NOT.
    expect(JSON.stringify(count.mock.calls[2])).toContain('"none"');
  });

  it('confirm-refund-queue: flags only REFUND_PENDING orders with an evidenced refund', async () => {
    const pending = {
      ...row('o1'),
      status: 'CANCELLED',
      order_cancellation_requests: [
        {
          id: 'r1',
          order_id: 'o1',
          status: 'REFUND_PENDING',
          requested_at: new Date('2026-12-10T01:00:00.000Z'),
          reason: 'Khách đổi ý',
          requested_snapshot: {},
          decision_snapshot: {},
          decided_at: new Date('2026-12-10T02:00:00.000Z'),
          refund_amount: null,
          payment_credit: null,
          deduction_amount: null,
          approved_cost: null,
          decision_reason: null,
        },
      ],
    };
    const refunds = jest.fn().mockResolvedValue([{ order_id: 'o1' }]);
    const prisma = {
      orders: {
        count: jest.fn().mockResolvedValue(2),
        findMany: jest.fn().mockResolvedValue([pending, row('o2')]),
      },
      payment_transactions: {
        groupBy: jest.fn().mockResolvedValue([]),
        findMany: refunds,
      },
    };
    const page = await new PrismaOrderingOrdersDelegate(
      prisma as unknown as LegacyPrismaService,
    ).listAdminOrders({ needsAction: 'CONFIRM_REFUND' });
    expect(page.items.map((item) => item.refundAwaitingConfirmation)).toEqual([
      true,
      false,
    ]);
    // Only the REFUND_PENDING order is looked up.
    expect(JSON.stringify(refunds.mock.calls[0])).toContain('["o1"]');
  });
});

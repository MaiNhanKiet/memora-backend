import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { PrismaOrderingOrdersDelegate } from './prisma-ordering-orders.delegate';

describe('order-stage-filter', () => {
  it('filters a stage as its set of statuses', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      orders: { findMany, count: jest.fn().mockResolvedValue(0) },
      payment_transactions: { groupBy: jest.fn().mockResolvedValue([]) },
    };
    await new PrismaOrderingOrdersDelegate(
      prisma as unknown as LegacyPrismaService,
    ).listAdminOrders({ stage: 'QUOTE_PAYMENT' });
    expect(JSON.stringify(findMany.mock.calls[0])).toContain(
      '{"status":{"in":["PENDING_FINAL_QUOTE","AWAITING_FINAL_CONFIRMATION","AWAITING_P2"]}}',
    );
  });

  it('counts orders per stage from one grouped read', async () => {
    const prisma = {
      orders: {
        groupBy: jest.fn().mockResolvedValue([
          { status: 'AWAITING_P1', _count: { _all: 7 } },
          { status: 'DESIGN_IN_PROGRESS', _count: { _all: 5 } },
          { status: 'READY_FOR_HANDOVER', _count: { _all: 30 } },
          { status: 'CANCELLED', _count: { _all: 11 } },
          { status: 'COMPLETED', _count: { _all: 19 } },
        ]),
      },
    };
    await expect(
      new PrismaOrderingOrdersDelegate(
        prisma as unknown as LegacyPrismaService,
      ).countAdminOrderStages(),
    ).resolves.toEqual({
      DEPOSIT_DESIGN: 12,
      QUOTE_PAYMENT: 0,
      PRODUCTION: 0,
      HANDOVER: 30,
      CLOSED: 30,
    });
  });
});

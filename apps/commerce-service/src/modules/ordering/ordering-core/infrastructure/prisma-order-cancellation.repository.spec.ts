import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { PRE_LOCK_CANCELLATION } from '../domain/pre-lock-cancellation';
import { PrismaOrderCancellationRepository } from './prisma-order-cancellation.repository';

const ORDER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OWNER_ID = '33333333-3333-4333-8333-333333333333';
const P2_PAYMENT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('PrismaOrderCancellationRepository.saveRequest before the Production Lock', () => {
  it('stores the refund destination the customer chose', async () => {
    const create = jest.fn(({ data }: { data: Record<string, unknown> }) => ({
      id: 'request-1',
      status: 'REQUESTED',
      requested_at: new Date('2026-12-10T09:00:00Z'),
      reason: data.reason,
      requested_snapshot: data.requested_snapshot,
      decision_snapshot: null,
      decision_reason: null,
      decided_at: null,
      payment_credit: null,
      deduction_amount: null,
      refund_amount: null,
    }));
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      orders: {
        findUnique: jest.fn().mockResolvedValue({
          id: ORDER_ID,
          status: 'AWAITING_P2',
          owner_customer_identity_id: OWNER_ID,
        }),
      },
      order_cancellation_requests: {
        findFirst: jest.fn().mockResolvedValue(null),
        create,
      },
      ring_items: {
        findMany: jest.fn().mockResolvedValue([
          {
            ring_item_versions_ring_items_current_version_idToring_item_versions:
              { personalization_package: 'FINGERPRINT' },
          },
        ]),
      },
      payment_transactions: {
        findFirst: jest.fn().mockResolvedValue({ id: 'p1-payment' }),
      },
    };
    const prisma = {
      $transaction: jest.fn((fn: (client: unknown) => Promise<unknown>) =>
        fn(tx),
      ),
    };
    const repository = new PrismaOrderCancellationRepository(
      prisma as unknown as LegacyPrismaService,
    );

    const summary = await repository.saveRequest(
      ORDER_ID,
      OWNER_ID,
      'Changed my mind',
      { preLock: true, lockId: '', finalConfirmationId: '', stage: 'NONE' },
      undefined,
      P2_PAYMENT_ID,
    );

    expect(summary.status).toBe('REQUESTED');
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]).toMatchObject([
      {
        data: {
          refund_destination_payment_id: P2_PAYMENT_ID,
          requested_snapshot: { kind: PRE_LOCK_CANCELLATION },
        },
      },
    ]);
  });
});

import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { LegacyPrismaService } from '../../../persistence/legacy-prisma/legacy-prisma.service';
import type { ObjectStoragePort } from '../../shared/object-storage/object-storage.port';
import type { OrderMilestones } from '../../shared/order-milestones/order-milestones.port';
import { PickupExceptionUseCases } from './application/pickup-exception.use-cases';
import { PrismaPickupExceptionRepository } from './infrastructure/prisma-pickup-exception.repository';

const ORDER_A = '11111111-1111-4111-8111-111111111111';
const ORDER_B = '22222222-2222-4222-8222-222222222222';
const RING_1 = 'a1111111-1111-4111-8111-111111111111';
const RING_2 = 'a2222222-2222-4222-8222-222222222222';
const STAFF = '99999999-9999-4999-8999-999999999999';

interface EventRow {
  id: string;
  order_id: string;
  event_type: string;
  payload_json: Record<string, unknown>;
  created_at: Date;
  processed_at: Date | null;
}

const exception = (
  id: string,
  orderId: string,
  ringItemId: string,
  recoveryId: string,
  createdAt: string,
  evidenceKey?: string,
): EventRow => ({
  id,
  order_id: orderId,
  event_type: 'PICKUP_EXCEPTION',
  created_at: new Date(createdAt),
  processed_at: new Date(createdAt),
  payload_json: {
    issueCode: 'RING_DAMAGED',
    ringItemIds: [ringItemId],
    note: 'Trầy',
    reportedByUserId: STAFF,
    recoveryId,
    productionExceptionIds: [],
    revokedSessionIds: [],
    ...(evidenceKey && {
      evidence: { key: evidenceKey, contentType: 'image/jpeg' },
    }),
  },
});

const recovery = (
  id: string,
  orderId: string,
  processed: boolean,
): EventRow => ({
  id,
  order_id: orderId,
  event_type: 'HANDOVER_DAMAGE_EXCEPTION',
  created_at: new Date('2026-12-10T01:00:00.000Z'),
  processed_at: processed ? new Date('2026-12-10T05:00:00.000Z') : null,
  payload_json: {},
});

// Order A: two rings, one exception still in recovery and one recovered. Order B: one open exception.
const EVENTS: EventRow[] = [
  exception(
    'e0000000-0000-4000-8000-00000000000a',
    ORDER_A,
    RING_1,
    'r0000000-0000-4000-8000-00000000000a',
    '2026-12-10T02:00:00.000Z',
    'fulfillment/pickup-evidence/a.jpg',
  ),
  recovery('r0000000-0000-4000-8000-00000000000a', ORDER_A, false),
  exception(
    'e0000000-0000-4000-8000-00000000000b',
    ORDER_A,
    RING_2,
    'r0000000-0000-4000-8000-00000000000b',
    '2026-12-09T02:00:00.000Z',
  ),
  recovery('r0000000-0000-4000-8000-00000000000b', ORDER_A, true),
  exception(
    'e0000000-0000-4000-8000-00000000000c',
    ORDER_B,
    RING_1,
    'r0000000-0000-4000-8000-00000000000c',
    '2026-12-10T03:00:00.000Z',
  ),
  recovery('r0000000-0000-4000-8000-00000000000c', ORDER_B, false),
];

function repository() {
  const prisma = {
    fulfillment_events: {
      findMany: jest.fn(
        ({ where }: { where: { order_id: string; event_type: string } }) =>
          Promise.resolve(
            EVENTS.filter(
              (row) =>
                row.order_id === where.order_id &&
                row.event_type === where.event_type,
            ).sort((a, b) => b.created_at.getTime() - a.created_at.getTime()),
          ),
      ),
      findUnique: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(EVENTS.find((row) => row.id === where.id) ?? null),
      ),
    },
  } as unknown as LegacyPrismaService;
  const storage = {
    presignGet: jest.fn((key: string) =>
      Promise.resolve({ url: 'https://storage.example/' + key }),
    ),
  } as unknown as ObjectStoragePort;
  return new PrismaPickupExceptionRepository(prisma, storage);
}

describe('07 pickup exceptions of an order', () => {
  it('OPEN lists only exceptions whose recovery is still open, never another order', async () => {
    const items = await repository().list(ORDER_A, true);
    expect(items.map(({ id }) => id)).toEqual([
      'e0000000-0000-4000-8000-00000000000a',
    ]);
    expect(items[0]).toMatchObject({
      orderId: ORDER_A,
      ringItemIds: [RING_1],
      recoveryOpen: true,
    });
  });

  it('ALL lists both rings of the order, newest first, with their recovery state', async () => {
    const items = await repository().list(ORDER_A, false);
    expect(items.map(({ id, recoveryOpen }) => [id, recoveryOpen])).toEqual([
      ['e0000000-0000-4000-8000-00000000000a', true],
      ['e0000000-0000-4000-8000-00000000000b', false],
    ]);
    expect(items.every(({ orderId }) => orderId === ORDER_A)).toBe(true);
  });

  function useCases(getContext: jest.Mock) {
    const repo = repository();
    const list = jest.spyOn(repo, 'list');
    return {
      list,
      target: new PickupExceptionUseCases(repo, {
        getContext,
      } as unknown as OrderMilestones),
    };
  }

  it('defaults to OPEN and returns the status, ring items and a signed photo URL', async () => {
    const { target, list } = useCases(
      jest.fn().mockResolvedValue({ orderId: ORDER_A }),
    );
    const { items } = await target.list({
      actor: { userId: STAFF },
      orderId: ORDER_A.toUpperCase(),
    });
    expect(list).toHaveBeenCalledWith(ORDER_A, true);
    expect(items).toEqual([
      expect.objectContaining({
        exceptionId: 'e0000000-0000-4000-8000-00000000000a',
        orderId: ORDER_A,
        ringItemIds: [RING_1],
        status: 'RECOVERY_IN_PROGRESS',
        hasEvidence: true,
        evidenceUrl:
          'https://storage.example/fulfillment/pickup-evidence/a.jpg',
      }),
    ]);
    const all = await target.list({
      actor: { userId: STAFF },
      orderId: ORDER_A,
      status: 'ALL',
    });
    expect(all.items.map(({ status }) => status)).toEqual([
      'RECOVERY_IN_PROGRESS',
      'RECOVERED',
    ]);
  });

  it('rejects an unknown filter and reports an unknown order as 404', async () => {
    const missing = jest
      .fn()
      .mockRejectedValue(new NotFoundException('Order not found'));
    const { target, list } = useCases(missing);
    await expect(
      target.list({
        actor: { userId: STAFF },
        orderId: ORDER_A,
        status: 'CLOSED' as never,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      target.list({ actor: { userId: STAFF }, orderId: ORDER_A }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(list).not.toHaveBeenCalled();
  });
});

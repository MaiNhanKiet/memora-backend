import { Prisma } from '../../../../../generated/prisma/client';
import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  PrismaAuditRepository,
  toAuditEventsWhere,
} from './prisma-audit.repository';

const EVENT = {
  id: '11111111-1111-4111-8111-111111111111',
  actorUserId: '22222222-2222-4222-8222-222222222222',
  action: 'GUEST_MERGED',
  entityType: 'users',
};

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('failed', {
    code,
    clientVersion: 'test',
  });
}

describe('PrismaAuditRepository', () => {
  const createMany = jest.fn();
  const repository = new PrismaAuditRepository({
    audit_events: { createMany },
  } as unknown as PrismaService);

  beforeEach(() => jest.resetAllMocks());

  it('says whether the event is new', async () => {
    createMany.mockResolvedValueOnce({ count: 1 });
    await expect(repository.store(EVENT)).resolves.toBe(true);
    createMany.mockResolvedValueOnce({ count: 0 });
    await expect(repository.store(EVENT)).resolves.toBe(false);
  });

  it('keeps the event of an actor whose row is gone', async () => {
    createMany
      .mockRejectedValueOnce(prismaError('P2003'))
      .mockResolvedValueOnce({ count: 1 });
    await expect(repository.store(EVENT)).resolves.toBe(true);
    const [, [second]] = createMany.mock.calls as [
      unknown,
      [{ data: [{ id: string; actor_user_id: string | null }] }],
    ];
    expect(second.data[0]).toMatchObject({
      id: EVENT.id,
      actor_user_id: null,
    });
  });

  it('lets any other failure reach the queue, which tries again', async () => {
    createMany.mockRejectedValue(prismaError('P1001'));
    await expect(repository.store(EVENT)).rejects.toThrow('failed');
    expect(createMany).toHaveBeenCalledTimes(1);
  });
});

it('filters on the name of a changed field', () => {
  expect(
    toAuditEventsWhere({
      entityType: 'settings',
      field: 'deposit_percent',
      fromDate: new Date(0),
      skip: 0,
      take: 20,
    }),
  ).toMatchObject({
    entity_type: 'settings',
    changes: { path: ['deposit_percent'], not: Prisma.AnyNull },
    created_at: { gte: new Date(0) },
  });
});

import { ConflictException } from '@nestjs/common';
import { PrismaProductionRouteRepository } from './prisma-production-route.repository';
import type { PrismaService } from '../../../../persistence/prisma/prisma.service';

const TEMPLATE = '44444444-4444-4444-8444-444444444444';
const USER = '22222222-2222-4222-8222-222222222222';

function setup(createError?: Error) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    laser_process_profiles: { findMany: jest.fn() },
    production_routes: {
      aggregate: jest.fn().mockResolvedValue({ _max: { version_no: 2 } }),
      findMany: jest.fn().mockResolvedValue([{ id: 'old-1' }]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn((a: { data: Record<string, unknown> }) =>
        createError
          ? Promise.reject(createError)
          : Promise.resolve({ id: 'new', ...a.data }),
      ),
    },
  };
  const prisma = {
    $transaction: (fn: (t: unknown) => unknown) => fn(tx),
  } as unknown as PrismaService;
  return { tx, repo: new PrismaProductionRouteRepository(prisma) };
}

const input = {
  ringTemplateId: TEMPLATE,
  routeCode: 'STANDARD',
  name: 'Standard',
  actorUserId: USER,
  profileIds: [],
  verifyProfiles: jest.fn(),
  steps: [
    {
      code: 'PREPARE',
      name: 'Prepare',
      sequenceNo: 1,
      requiredSkills: [],
      laserProfiles: [],
      requiredPermission: 'PRODUCTION_STEP_EXECUTE' as const,
    },
  ],
};

describe('PrismaProductionRouteRepository', () => {
  it('activates the next version and deactivates the previous ACTIVE one', async () => {
    const { repo, tx } = setup();
    const result = await repo.createVersion(input);
    expect(result).toMatchObject({
      versionNo: 3,
      status: 'ACTIVE',
      createdByUserId: USER,
      approvedByUserId: USER,
      deactivatedRouteIds: ['old-1'],
    });
    expect(tx.production_routes.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['old-1'] } },
      data: { status: 'INACTIVE', effective_to: expect.any(Date) as Date },
    });
    expect(tx.production_routes.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          ring_template_id: TEMPLATE,
          route_code: 'STANDARD',
          status: 'ACTIVE',
        }) as object,
      }),
    );
  });

  it('maps a unique violation to 409', async () => {
    const { repo } = setup(
      Object.assign(new Error('unique'), { code: 'P2002' }),
    );
    await expect(repo.createVersion(input)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});

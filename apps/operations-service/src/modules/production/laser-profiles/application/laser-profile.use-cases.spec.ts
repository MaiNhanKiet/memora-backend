import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { LaserProfile } from '@app/contracts';
import { LaserProfileUseCases } from './laser-profile.use-cases';
import type {
  LaserMaterialCatalog,
  LaserProfileRepository,
  NewLaserProfile,
} from './laser-profile.repository';

const MATERIAL = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const PROFILE = '33333333-3333-4333-8333-333333333333';

function create(overrides: Record<string, unknown> = {}) {
  return {
    actor: { userId: USER },
    code: 'GOLD_FP',
    materialId: MATERIAL,
    machineCode: 'LASER-01',
    personalizationType: 'FINGERPRINT',
    expectedDepthMm: 0.1,
    ...overrides,
  } as never;
}

function setup(materialExists = true) {
  const created: NewLaserProfile[] = [];
  const createDraft = jest.fn((input: NewLaserProfile) => {
    created.push(input);
    return Promise.resolve({ profileId: PROFILE } as LaserProfile);
  });
  const approve = jest.fn().mockResolvedValue({ profileId: PROFILE });
  const profiles: LaserProfileRepository = {
    list: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    createDraft,
    approve,
  };
  const materials: LaserMaterialCatalog = {
    assertMaterialExists: jest.fn(() =>
      materialExists
        ? Promise.resolve()
        : Promise.reject(new NotFoundException('MATERIAL_NOT_FOUND')),
    ),
  };
  return {
    useCases: new LaserProfileUseCases(profiles, materials),
    createDraft,
    approve,
    created,
  };
}

describe('LaserProfileUseCases', () => {
  it('creates a draft with defaults for the actor', async () => {
    const { useCases, created } = setup();
    await useCases.create(create(), USER);
    expect(created[0]).toMatchObject({ passes: 1, createdByUserId: USER });
  });

  it.each([
    { code: 'bad code' },
    { machineCode: '' },
    { personalizationType: 'OTHER' },
    { expectedDepthMm: 0 },
    { powerPct: 101 },
    { speedMmS: 0 },
    { passes: 0 },
    { depthToleranceMm: -1 },
    { materialId: 'nope' },
  ])('rejects invalid input %j', async (override) => {
    const { useCases, createDraft } = setup();
    await expect(
      useCases.create(create(override), USER),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('rejects an unknown material before writing', async () => {
    const { useCases, createDraft } = setup(false);
    await expect(useCases.create(create(), USER)).rejects.toThrow(
      'MATERIAL_NOT_FOUND',
    );
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('passes the approval guard to the repository', async () => {
    const { useCases, approve } = setup();
    await useCases.approve(
      {
        actor: { userId: USER },
        profileId: PROFILE,
        expectedUpdatedAt: '2026-12-09T00:00:00.000Z',
      },
      USER,
    );
    expect(approve).toHaveBeenCalledWith({
      profileId: PROFILE,
      approvedByUserId: USER,
      expectedUpdatedAt: new Date('2026-12-09T00:00:00.000Z'),
    });
  });

  it('rejects a malformed id or timestamp on approve', () => {
    const { useCases } = setup();
    expect(() => useCases.approve({ actor: {}, profileId: 'x' }, USER)).toThrow(
      BadRequestException,
    );
    expect(() =>
      useCases.approve(
        { actor: {}, profileId: PROFILE, expectedUpdatedAt: 'nope' },
        USER,
      ),
    ).toThrow(BadRequestException);
  });

  it('bounds list pagination', async () => {
    const { useCases } = setup();
    await expect(
      useCases.list({ actor: {}, page: 1, limit: 101 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      useCases.list({ actor: {}, page: 1, limit: 20 }),
    ).resolves.toMatchObject({ total: 0, page: 1, limit: 20 });
  });
});

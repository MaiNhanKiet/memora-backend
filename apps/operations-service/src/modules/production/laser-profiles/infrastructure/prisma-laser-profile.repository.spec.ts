import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaLaserProfileRepository } from './prisma-laser-profile.repository';
import type { PrismaService } from '../../../../persistence/prisma/prisma.service';

const ID = '33333333-3333-4333-8333-333333333333';
const USER = '22222222-2222-4222-8222-222222222222';
const T0 = new Date('2026-12-09T00:00:00.000Z');

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    code: 'GOLD_FP',
    material_id: '11111111-1111-4111-8111-111111111111',
    machine_code: 'LASER-01',
    personalization_type: 'FINGERPRINT',
    power_pct: null,
    speed_mm_s: null,
    frequency_khz: null,
    passes: 1,
    focus_offset_mm: null,
    expected_depth_mm: 0.1,
    depth_tolerance_mm: null,
    version_no: 1,
    status: 'DRAFT',
    effective_from: null,
    effective_to: null,
    created_by_user_id: USER,
    approved_by_user_id: null,
    approved_at: null,
    created_at: T0,
    updated_at: T0,
    ...overrides,
  };
}

function repo(tx: Record<string, unknown>) {
  const prisma = {
    $transaction: (fn: (t: unknown) => unknown) => fn(tx),
  } as unknown as PrismaService;
  return new PrismaLaserProfileRepository(prisma);
}

function txWith(
  existing: unknown[],
  created: jest.Mock = jest.fn((a: { data: { version_no: number } }) =>
    Promise.resolve(row({ version_no: a.data.version_no })),
  ),
) {
  return {
    $queryRaw: jest.fn().mockResolvedValue([]),
    laser_process_profiles: {
      findMany: jest.fn().mockResolvedValue(existing),
      create: created,
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };
}

const input = {
  code: 'GOLD_FP',
  materialId: '11111111-1111-4111-8111-111111111111',
  machineCode: 'LASER-01',
  personalizationType: 'FINGERPRINT',
  passes: 1,
  expectedDepthMm: 0.1,
  createdByUserId: USER,
};

describe('PrismaLaserProfileRepository', () => {
  it('starts at version 1 and increments the latest version', async () => {
    const first = await repo(txWith([])).createDraft(input);
    expect(first.versionNo).toBe(1);
    const next = await repo(txWith([row({ version_no: 3 })])).createDraft(
      input,
    );
    expect(next.versionNo).toBe(4);
  });

  it('refuses a code reused for another machine', async () => {
    await expect(
      repo(txWith([row({ machine_code: 'LASER-02' })])).createDraft(input),
    ).rejects.toThrow('LASER_PROFILE_CODE_CONFLICT');
  });

  it('maps a unique violation to 409', async () => {
    const create = jest
      .fn()
      .mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));
    await expect(
      repo(txWith([], create)).createDraft(input),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  describe('approve', () => {
    const args = { profileId: ID, approvedByUserId: USER };

    it('approves a DRAFT, allowing self-approval', async () => {
      const tx = txWith([]);
      tx.laser_process_profiles.findUnique.mockResolvedValue(row());
      tx.laser_process_profiles.update.mockImplementation(
        (a: { data: Record<string, unknown> }) =>
          Promise.resolve(row({ ...a.data })),
      );
      const result = await repo(tx).approve({ ...args, expectedUpdatedAt: T0 });
      expect(result).toMatchObject({
        status: 'ACTIVE',
        approvedByUserId: USER,
      });
      expect(result.approvedAt).toBeDefined();
    });

    it('404 when missing', async () => {
      const tx = txWith([]);
      tx.laser_process_profiles.findUnique.mockResolvedValue(null);
      await expect(repo(tx).approve(args)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('409 when not DRAFT', async () => {
      const tx = txWith([]);
      tx.laser_process_profiles.findUnique.mockResolvedValue(
        row({ status: 'ACTIVE' }),
      );
      await expect(repo(tx).approve(args)).rejects.toThrow(
        'LASER_PROFILE_NOT_DRAFT',
      );
    });

    it('409 when expectedUpdatedAt is stale', async () => {
      const tx = txWith([]);
      tx.laser_process_profiles.findUnique.mockResolvedValue(row());
      await expect(
        repo(tx).approve({
          ...args,
          expectedUpdatedAt: new Date('2026-01-01T00:00:00.000Z'),
        }),
      ).rejects.toThrow('LASER_PROFILE_CHANGED');
      expect(tx.laser_process_profiles.update).not.toHaveBeenCalled();
    });
  });
});

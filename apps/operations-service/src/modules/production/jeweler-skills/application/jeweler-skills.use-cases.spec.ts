import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { JewelerSkillsUseCases } from './jeweler-skills.use-cases';
import type {
  JewelerSkillRecord,
  JewelerSkillsRepository,
} from './jeweler-skills.repository';

const JEWELER = '8c1f6a52-3b0c-4a53-9d0a-0d1a2b3c4d5e';
const ACTOR = '11111111-2222-4333-8444-555555555555';

function record(over: Partial<JewelerSkillRecord> = {}): JewelerSkillRecord {
  return {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    jeweler_user_id: JEWELER,
    skill_code: 'POLISHING',
    level: 2,
    active: true,
    verified_by_user_id: ACTOR,
    verified_at: new Date('2026-12-01T00:00:00Z'),
    expires_at: null,
    notes: null,
    created_at: new Date('2026-12-01T00:00:00Z'),
    updated_at: new Date('2026-12-01T00:00:00Z'),
    ...over,
  };
}

function setup(eligible = true) {
  const repo = {
    list: jest.fn(),
    upsert: jest.fn((input: { level: number }) =>
      Promise.resolve(record({ level: input.level })),
    ),
  } satisfies JewelerSkillsRepository;
  const canExecuteSteps = jest.fn(() => Promise.resolve(eligible));
  return {
    repo,
    canExecuteSteps,
    useCases: new JewelerSkillsUseCases(repo, { canExecuteSteps }),
  };
}

const base = {
  actor: {},
  jewelerId: JEWELER,
  skillCode: 'POLISHING',
  level: 2,
};

describe('JewelerSkillsUseCases.upsert', () => {
  it('stores defaults, nulls absent optional fields and returns effective', async () => {
    const { useCases, repo } = setup();
    const result = await useCases.upsert(base, ACTOR);
    expect(repo.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        jewelerId: JEWELER,
        active: true,
        expiresAt: null,
        notes: null,
        actorId: ACTOR,
      }),
    );
    expect(result.effective).toBe(true);
    expect(result.verifiedByUserId).toBe(ACTOR);
  });

  it('rejects an ineligible jeweler with JEWELER_NOT_FOUND', async () => {
    const { useCases, repo } = setup(false);
    await expect(useCases.upsert(base, ACTOR)).rejects.toThrow(
      new NotFoundException('JEWELER_NOT_FOUND'),
    );
    expect(repo.upsert).not.toHaveBeenCalled();
  });

  it.each([
    ['bad skill code', { skillCode: 'polishing' }],
    ['long skill code', { skillCode: 'A'.repeat(61) }],
    ['level 0', { level: 0 }],
    ['level 4', { level: 4 }],
    ['fractional level', { level: 1.5 }],
    ['bad jeweler id', { jewelerId: 'nope' }],
    ['past expiry', { expiresAt: '2000-01-01T00:00:00Z' }],
    ['non-iso expiry', { expiresAt: 'tomorrow' }],
    ['long notes', { notes: 'x'.repeat(2001) }],
    ['bad expectedUpdatedAt', { expectedUpdatedAt: 'yesterday' }],
  ])('rejects %s with 400 before calling IAM', async (_name, patch) => {
    const { useCases, canExecuteSteps } = setup();
    await expect(
      useCases.upsert({ ...base, ...patch }, ACTOR),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(canExecuteSteps).not.toHaveBeenCalled();
  });

  it('passes expectedUpdatedAt through and surfaces the repository conflict', async () => {
    const { useCases, repo } = setup();
    repo.upsert.mockRejectedValueOnce(
      new ConflictException('JEWELER_SKILL_CHANGED'),
    );
    await expect(
      useCases.upsert(
        { ...base, expectedUpdatedAt: '2026-12-01T00:00:00.000Z' },
        ACTOR,
      ),
    ).rejects.toThrow('JEWELER_SKILL_CHANGED');
    expect(repo.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedUpdatedAt: new Date('2026-12-01T00:00:00.000Z'),
      }),
    );
  });
});

describe('JewelerSkillsUseCases.list', () => {
  it('computes effective per row', async () => {
    const { useCases, repo } = setup();
    repo.list.mockResolvedValue({
      items: [
        record(),
        record({ active: false }),
        record({ verified_at: null }),
        record({ expires_at: new Date('2000-01-01T00:00:00Z') }),
        record({ expires_at: new Date('2999-01-01T00:00:00Z') }),
      ],
      total: 5,
    });
    const res = await useCases.list({ actor: {}, page: 1, limit: 20 });
    expect(res.items.map((i) => i.effective)).toEqual([
      true,
      false,
      false,
      false,
      true,
    ]);
    expect(res.total).toBe(5);
  });

  it('rejects invalid paging', async () => {
    const { useCases } = setup();
    await expect(
      useCases.list({ actor: {}, page: 1, limit: 101 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

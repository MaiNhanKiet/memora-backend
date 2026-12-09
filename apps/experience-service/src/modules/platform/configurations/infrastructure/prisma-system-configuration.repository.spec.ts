import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  SYSTEM_CONFIGURATION_CONFLICT,
  SYSTEM_CONFIGURATION_NOT_FOUND,
  SYSTEM_CONFIGURATION_REQUEST_ID_IN_USE,
} from '@app/contracts';
import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { UpdateSystemConfigurationCommand } from '../application/system-configuration.repository';
import { PrismaSystemConfigurationRepository } from './prisma-system-configuration.repository';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const OTHER_ADMIN = '33333333-3333-4333-8333-333333333333';
const REQUEST_ID = '22222222-2222-4222-8222-222222222222';
const SEEDED_AT = new Date('2026-12-10T07:00:00.000Z');

interface Row {
  id: string;
  config_key: string;
  config_value_json: unknown;
  value_type: string;
  version_no: number;
  status: string;
  description: string | null;
  effective_from: Date | null;
  effective_to: Date | null;
  updated_by_user_id: string | null;
  request_id: string | null;
  updated_at: Date;
  created_at: Date;
}

function seeded(key: string, value: unknown): Row {
  return {
    id: key,
    config_key: key,
    config_value_json: value,
    value_type: 'NUMBER',
    version_no: 1,
    status: 'ACTIVE',
    description: 'seed',
    effective_from: SEEDED_AT,
    effective_to: null,
    updated_by_user_id: null,
    request_id: null,
    updated_at: SEEDED_AT,
    created_at: SEEDED_AT,
  };
}

/** In-memory stand-in for the rows a transaction sees. */
function fakePrisma(rows: Row[]) {
  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(
      ([field, value]) => row[field as keyof Row] === value,
    );
  const table = {
    findFirst: jest.fn(({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(rows.find((row) => matches(row, where)) ?? null),
    ),
    update: jest.fn(
      ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
        const row = rows.find((candidate) => candidate.id === where.id)!;
        Object.assign(row, data);
        return Promise.resolve(row);
      },
    ),
    create: jest.fn(({ data }: { data: Partial<Row> }) => {
      const row = { id: `v${rows.length + 1}`, ...data } as Row;
      rows.push(row);
      return Promise.resolve(row);
    }),
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    system_configurations: table,
  };
  const prisma = {
    system_configurations: table,
    $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    ),
  };
  return { prisma: prisma as unknown as PrismaService, table, rows };
}

function command(
  overrides: Partial<UpdateSystemConfigurationCommand> = {},
): UpdateSystemConfigurationCommand {
  return {
    key: 'REDELIVERY_FEE_VND',
    value: 40000,
    expectedVersion: 1,
    requestId: REQUEST_ID,
    actorUserId: ADMIN,
    ...overrides,
  };
}

describe('PrismaSystemConfigurationRepository.update', () => {
  it('adds version + 1 as ACTIVE and closes the previous version', async () => {
    const { prisma, rows } = fakePrisma([seeded('REDELIVERY_FEE_VND', 30000)]);
    const repository = new PrismaSystemConfigurationRepository(prisma);

    const result = await repository.update(command());

    expect(result).toMatchObject({
      key: 'REDELIVERY_FEE_VND',
      value: 40000,
      version: 2,
      status: 'ACTIVE',
      updatedByUserId: ADMIN,
      requestId: REQUEST_ID,
    });
    const [previous, current] = rows;
    expect(previous.status).toBe('INACTIVE');
    expect(previous.effective_to).toEqual(current.effective_from);
    expect(previous.effective_to!.getTime()).toBeGreaterThan(
      SEEDED_AT.getTime(),
    );
    expect(current).toMatchObject({
      version_no: 2,
      status: 'ACTIVE',
      value_type: 'NUMBER',
      request_id: REQUEST_ID,
    });
  });

  it('is 409 SYSTEM_CONFIGURATION_CONFLICT when expectedVersion is stale', async () => {
    const { prisma, rows } = fakePrisma([seeded('REDELIVERY_FEE_VND', 30000)]);
    const repository = new PrismaSystemConfigurationRepository(prisma);
    await repository.update(command());

    await expect(
      repository.update(
        command({
          requestId: '44444444-4444-4444-8444-444444444444',
          value: 50000,
        }),
      ),
    ).rejects.toThrow(new ConflictException(SYSTEM_CONFIGURATION_CONFLICT));
    expect(rows).toHaveLength(2);
  });

  it('replays the same requestId and rejects it with other data', async () => {
    const { prisma, rows } = fakePrisma([seeded('REDELIVERY_FEE_VND', 30000)]);
    const repository = new PrismaSystemConfigurationRepository(prisma);
    const first = await repository.update(command());

    // Same request again (expectedVersion is now stale, the replay still wins).
    await expect(repository.update(command())).resolves.toEqual(first);
    expect(rows).toHaveLength(2);

    await expect(repository.update(command({ value: 45000 }))).rejects.toThrow(
      new ConflictException(SYSTEM_CONFIGURATION_REQUEST_ID_IN_USE),
    );
    await expect(
      repository.update(command({ actorUserId: OTHER_ADMIN })),
    ).rejects.toThrow(
      new ConflictException(SYSTEM_CONFIGURATION_REQUEST_ID_IN_USE),
    );
  });

  it('is 404 when the key has no stored row', async () => {
    const { prisma } = fakePrisma([]);
    const repository = new PrismaSystemConfigurationRepository(prisma);
    await expect(repository.update(command())).rejects.toThrow(
      new NotFoundException(SYSTEM_CONFIGURATION_NOT_FOUND),
    );
  });

  it('applies the linked rule to the partner ACTIVE value', async () => {
    const { prisma, rows } = fakePrisma([
      seeded('DELIVERY_HOLD_HOURS', 24),
      seeded('DELIVERY_HOLD_REMINDER_HOURS', 12),
    ]);
    const repository = new PrismaSystemConfigurationRepository(prisma);
    const allows = jest.fn((reminder: unknown) => Number(reminder) < 10);

    await expect(
      repository.update(
        command({
          key: 'DELIVERY_HOLD_HOURS',
          value: 10,
          linked: { key: 'DELIVERY_HOLD_REMINDER_HOURS', allows },
        }),
      ),
    ).rejects.toThrow(BadRequestException);
    expect(allows).toHaveBeenCalledWith(12);
    expect(rows).toHaveLength(2);
    expect(rows[0].status).toBe('ACTIVE');
  });
});

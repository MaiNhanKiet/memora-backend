import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  SYSTEM_CONFIGURATION_INVALID_VALUE,
  SYSTEM_CONFIGURATION_NOT_FOUND,
} from '@app/contracts';
import type {
  SystemConfigurationRecord,
  SystemConfigurationRepository,
  UpdateSystemConfigurationCommand,
} from './system-configuration.repository';
import { SystemConfigurationUseCases } from './system-configuration.use-cases';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const REQUEST_ID = '22222222-2222-4222-8222-222222222222';
const actor = { userId: ADMIN };

function record(
  key: string,
  value: unknown,
  version: number,
  status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE',
): SystemConfigurationRecord {
  const at = new Date(`2026-12-10T0${version}:00:00.000Z`);
  return {
    key,
    value,
    version,
    status,
    effectiveFrom: at,
    updatedByUserId: version > 1 ? ADMIN : undefined,
    updatedAt: at,
    createdAt: at,
  };
}

describe('SystemConfigurationUseCases', () => {
  let findActive: jest.Mock<
    Promise<SystemConfigurationRecord[]>,
    Parameters<SystemConfigurationRepository['findActive']>
  >;
  let listVersions: jest.Mock<
    Promise<SystemConfigurationRecord[]>,
    Parameters<SystemConfigurationRepository['listVersions']>
  >;
  let update: jest.Mock<
    Promise<SystemConfigurationRecord>,
    [UpdateSystemConfigurationCommand]
  >;
  let useCases: SystemConfigurationUseCases;

  beforeEach(() => {
    findActive = jest.fn<
      Promise<SystemConfigurationRecord[]>,
      Parameters<SystemConfigurationRepository['findActive']>
    >();
    findActive.mockResolvedValue([]);
    listVersions = jest.fn<
      Promise<SystemConfigurationRecord[]>,
      Parameters<SystemConfigurationRepository['listVersions']>
    >();
    listVersions.mockResolvedValue([]);
    update = jest.fn<
      Promise<SystemConfigurationRecord>,
      [UpdateSystemConfigurationCommand]
    >();
    useCases = new SystemConfigurationUseCases({
      findActive,
      listVersions,
      update,
    });
  });

  describe('list', () => {
    it('lists every key of the group, a key without a row at its default with version 0', async () => {
      findActive.mockResolvedValue([
        record('ROUTE_DEPARTURE_TIME', '07:30', 2),
      ]);
      const { items } = await useCases.list({ actor, group: 'ROUTE' });
      expect(items.map((item) => item.key)).toEqual([
        'ROUTE_DEPARTURE_TIME',
        'ROUTE_FIRST_STOP_MAX_MINUTES',
        'ROUTE_SERVICE_MINUTES_PER_STOP',
        'ROUTE_MAX_DURATION_HOURS',
      ]);
      expect(items[0]).toEqual({
        key: 'ROUTE_DEPARTURE_TIME',
        valueJson: '"07:30"',
        version: 2,
        updatedAt: '2026-12-10T02:00:00.000Z',
        updatedByUserId: ADMIN,
      });
      expect(items[3]).toEqual({
        key: 'ROUTE_MAX_DURATION_HOURS',
        valueJson: '8.5',
        version: 0,
      });
    });

    it('rejects an unknown group and a missing actor', async () => {
      await expect(useCases.list({ actor, group: 'BILLING' })).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        useCases.list({ actor: undefined as never }),
      ).rejects.toBeDefined();
    });
  });

  describe('update', () => {
    const base = {
      actor,
      expectedVersion: 1,
      requestId: REQUEST_ID.toUpperCase(),
    };

    it('passes the normalized value, the lower-case requestId and the actor', async () => {
      update.mockResolvedValue(
        record('DELIVERY_BOOKABLE_CAPACITY_RATIO', 0.9, 2),
      );
      const result = await useCases.update({
        ...base,
        key: 'DELIVERY_BOOKABLE_CAPACITY_RATIO',
        valueJson: '0.9',
      });
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'DELIVERY_BOOKABLE_CAPACITY_RATIO',
          value: 0.9,
          expectedVersion: 1,
          requestId: REQUEST_ID,
          actorUserId: ADMIN,
          linked: undefined,
        }),
      );
      expect(result).toMatchObject({ valueJson: '0.9', version: 2 });
    });

    it('is 404 SYSTEM_CONFIGURATION_NOT_FOUND for an unknown key', async () => {
      await expect(
        useCases.update({ ...base, key: 'UNKNOWN', valueJson: '1' }),
      ).rejects.toThrow(new NotFoundException(SYSTEM_CONFIGURATION_NOT_FOUND));
      expect(update).not.toHaveBeenCalled();
    });

    it.each([
      ['REDELIVERY_FEE_VND', '"30000"'],
      ['REDELIVERY_FEE_VND', '600000'],
      ['DELIVERY_BOOKING_CUTOFF_TIME', '"15:10"'],
      ['DELIVERY_BOOKING_CUTOFF_TIME', '1500'],
      ['MANAGER_ALERT_EMAIL', '"nope"'],
      ['DELIVERY_HOLD_HOURS', 'not json'],
      ['DELIVERY_HOLD_HOURS', ''],
    ])(
      'is 400 SYSTEM_CONFIGURATION_INVALID_VALUE for %s = %s',
      async (key, valueJson) => {
        await expect(
          useCases.update({ ...base, key, valueJson }),
        ).rejects.toThrow(
          new BadRequestException(SYSTEM_CONFIGURATION_INVALID_VALUE),
        );
        expect(update).not.toHaveBeenCalled();
      },
    );

    it('rejects a malformed requestId or expectedVersion', async () => {
      await expect(
        useCases.update({
          ...base,
          key: 'DELIVERY_HOLD_HOURS',
          valueJson: '24',
          requestId: 'x',
        }),
      ).rejects.toThrow('requestId must be a UUID');
      await expect(
        useCases.update({
          ...base,
          key: 'DELIVERY_HOLD_HOURS',
          valueJson: '24',
          expectedVersion: 0,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('checks the hold reminder against the hold hours under the repository lock', async () => {
      update.mockResolvedValue(record('DELIVERY_HOLD_HOURS', 12, 2));
      await useCases.update({
        ...base,
        key: 'DELIVERY_HOLD_HOURS',
        valueJson: '12',
      });
      const holdRule = update.mock.calls[0][0].linked!;
      expect(holdRule.key).toBe('DELIVERY_HOLD_REMINDER_HOURS');
      expect(holdRule.allows(12)).toBe(false); // reminder 12 h is not < hold 12 h
      expect(holdRule.allows(11)).toBe(true);
      expect(holdRule.allows(undefined)).toBe(false); // default reminder 12 h

      update.mockResolvedValue(record('DELIVERY_HOLD_REMINDER_HOURS', 0, 2));
      await useCases.update({
        ...base,
        key: 'DELIVERY_HOLD_REMINDER_HOURS',
        valueJson: '0',
      });
      const reminderRule = update.mock.calls[1][0].linked!;
      expect(reminderRule.key).toBe('DELIVERY_HOLD_HOURS');
      expect(reminderRule.allows(1)).toBe(true);
    });
  });

  describe('history', () => {
    it('returns the versions newest first with their status', async () => {
      listVersions.mockResolvedValue([
        { ...record('REDELIVERY_FEE_VND', 40000, 2) },
        {
          ...record('REDELIVERY_FEE_VND', 30000, 1, 'INACTIVE'),
          effectiveTo: new Date('2026-12-10T02:00:00.000Z'),
        },
      ]);
      const { items } = await useCases.history({
        actor,
        key: 'REDELIVERY_FEE_VND',
      });
      expect(listVersions).toHaveBeenCalledWith('REDELIVERY_FEE_VND', 100);
      expect(items).toEqual([
        expect.objectContaining({
          version: 2,
          valueJson: '40000',
          status: 'ACTIVE',
        }),
        expect.objectContaining({
          version: 1,
          valueJson: '30000',
          status: 'INACTIVE',
          effectiveTo: '2026-12-10T02:00:00.000Z',
        }),
      ]);
    });

    it('is 404 for an unknown key', async () => {
      await expect(useCases.history({ actor, key: 'NOPE' })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('get (service read)', () => {
    it('skips unknown keys and returns the stored ACTIVE values', async () => {
      findActive.mockResolvedValue([record('DELIVERY_HOLD_HOURS', 20, 3)]);
      const { items } = await useCases.get({
        keys: ['DELIVERY_HOLD_HOURS', 'FUTURE_KEY', 'DELIVERY_HOLD_HOURS'],
      });
      expect(findActive).toHaveBeenCalledWith(['DELIVERY_HOLD_HOURS']);
      expect(items).toEqual([
        expect.objectContaining({
          key: 'DELIVERY_HOLD_HOURS',
          valueJson: '20',
        }),
      ]);
    });

    it('rejects an empty key list (absent on the wire)', async () => {
      await expect(useCases.get({ keys: undefined as never })).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});

import { AUTHORIZATION_METADATA } from '@app/auth';
import { PERMISSIONS, SETTINGS } from '@app/contracts';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { PlatformSettingsGrpcClient } from '../../clients/platform-settings-grpc.client';
import { UpdateSettingDto } from '../dto/setting.dto';
import { SettingsController } from './settings.controller';

const ADMIN = { userId: '11111111-1111-4111-8111-111111111111' };
const SAVED_AT = '2026-12-27T08:00:00.000Z';

function handlerOf(name: 'list' | 'update'): object {
  return Object.getOwnPropertyDescriptor(SettingsController.prototype, name)!
    .value as object;
}

describe('SettingsController', () => {
  const client = { get: jest.fn(), update: jest.fn() };
  const controller = new SettingsController(
    client as unknown as PlatformSettingsGrpcClient,
  );

  beforeEach(() => jest.clearAllMocks());

  it('lets a Manager read and only setting.manage save', () => {
    expect(
      Reflect.getMetadata(
        AUTHORIZATION_METADATA.PERMISSIONS_ANY,
        handlerOf('list'),
      ),
    ).toEqual([PERMISSIONS.DELIVERY_MANAGE, PERMISSIONS.SETTING_MANAGE]);
    expect(
      Reflect.getMetadata(
        AUTHORIZATION_METADATA.PERMISSIONS,
        handlerOf('update'),
      ),
    ).toEqual([PERMISSIONS.SETTING_MANAGE]);
  });

  it('adds the default and the meaning, and skips a key it does not know', async () => {
    client.get.mockResolvedValue({
      items: [
        {
          key: 'deposit_percent',
          valueJson: '40',
          updatedAt: SAVED_AT,
          updatedByUserId: ADMIN.userId,
        },
        { key: 'delivery_cutoff_time', valueJson: '"16:00"' },
        { key: 'from_a_newer_experience', valueJson: '1' },
      ],
    });
    await expect(controller.list()).resolves.toEqual([
      {
        key: 'deposit_percent',
        value: 40,
        default: 50,
        description: SETTINGS.deposit_percent.description,
        updatedAt: SAVED_AT,
        updatedByUserId: ADMIN.userId,
      },
      {
        key: 'delivery_cutoff_time',
        value: '16:00',
        default: '16:00',
        description: SETTINGS.delivery_cutoff_time.description,
      },
    ]);
  });

  it.each([
    [undefined, {}],
    [null, { expectedUpdatedAt: '' }],
    [SAVED_AT, { expectedUpdatedAt: SAVED_AT }],
  ])(
    'sends the value as JSON and expectedUpdatedAt %j',
    async (expectedUpdatedAt, sent) => {
      client.update.mockResolvedValue({
        key: 'delivery_fee_bands',
        valueJson: '[{"max_km":10,"fee_vnd":0}]',
        updatedAt: SAVED_AT,
      });
      const value = [{ max_km: 10, fee_vnd: 0 }];
      const result = await controller.update(
        ADMIN,
        { key: 'delivery_fee_bands' },
        { value, expectedUpdatedAt },
      );
      expect(client.update).toHaveBeenCalledWith({
        actor: { userId: ADMIN.userId },
        key: 'delivery_fee_bands',
        valueJson: '[{"max_km":10,"fee_vnd":0}]',
        ...sent,
      });
      expect(result.value).toEqual(value);
    },
  );

  it.each([
    [{ value: 0 }, []],
    [{ value: 0, expectedUpdatedAt: null }, []],
    [{ value: { ai_min_weight_g: 3 }, expectedUpdatedAt: SAVED_AT }, []],
    [{}, ['value']],
    [{ value: null }, ['value']],
    [{ value: 1, expectedUpdatedAt: 'today' }, ['expectedUpdatedAt']],
  ])('checks the body %j', (body, wrong) => {
    const errors = validateSync(plainToInstance(UpdateSettingDto, body));
    expect(errors.map(({ property }) => property)).toEqual(wrong);
  });
});

import { AUTHORIZATION_METADATA } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import type { PlatformConfigurationGrpcClient } from '../../clients/platform-configuration-grpc.client';
import { SystemConfigurationsController } from './system-configurations.controller';

const ADMIN = {
  userId: '11111111-1111-4111-8111-111111111111',
  roles: ['ADMIN'],
  permissions: [PERMISSIONS.SYSTEM_SETTINGS_MANAGE],
};
const REQUEST_ID = '22222222-2222-4222-8222-222222222222';

/** The route handler function, where Nest stores the method decorators' metadata. */
function handlerOf(name: 'list' | 'update' | 'history'): object {
  return Object.getOwnPropertyDescriptor(
    SystemConfigurationsController.prototype,
    name,
  )!.value as object;
}

describe('SystemConfigurationsController', () => {
  const client = {
    list: jest.fn(),
    update: jest.fn(),
    history: jest.fn(),
  };
  const controller = new SystemConfigurationsController(
    client as unknown as PlatformConfigurationGrpcClient,
  );

  beforeEach(() => jest.clearAllMocks());

  it('keeps the read permission of the former settings route and SYSTEM_SETTINGS_MANAGE for changes', () => {
    const read = [
      PERMISSIONS.DELIVERY_ASSIGN,
      PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
    ];
    for (const handler of [handlerOf('list'), handlerOf('history')])
      expect(
        Reflect.getMetadata(AUTHORIZATION_METADATA.PERMISSIONS_ANY, handler),
      ).toEqual(read);
    expect(
      Reflect.getMetadata(
        AUTHORIZATION_METADATA.PERMISSIONS,
        handlerOf('update'),
      ),
    ).toEqual([PERMISSIONS.SYSTEM_SETTINGS_MANAGE]);
  });

  it('adds the registry facts to each value', async () => {
    client.list.mockResolvedValue({
      items: [
        {
          key: 'DELIVERY_BOOKING_CUTOFF_TIME',
          valueJson: '"16:00"',
          version: 2,
          updatedAt: '2026-12-10T08:00:00.000Z',
          updatedByUserId: ADMIN.userId,
        },
        { key: 'MANAGER_ALERT_EMAIL', valueJson: '""' },
        { key: 'KEY_FROM_A_NEWER_EXPERIENCE', valueJson: '1', version: 1 },
      ],
    });
    const result = await controller.list(ADMIN, { group: 'DELIVERY' });
    expect(client.list).toHaveBeenCalledWith({
      actor: { userId: ADMIN.userId },
      group: 'DELIVERY',
    });
    expect(result).toEqual([
      expect.objectContaining({
        key: 'DELIVERY_BOOKING_CUTOFF_TIME',
        group: 'DELIVERY',
        valueType: 'TIME',
        value: '16:00',
        default: '15:00',
        min: '08:00',
        max: '20:00',
        version: 2,
        updatedByUserId: ADMIN.userId,
      }),
      expect.objectContaining({
        key: 'MANAGER_ALERT_EMAIL',
        valueType: 'EMAIL',
        value: '',
        default: '',
        version: 0,
      }),
    ]);
    expect(result[1]).not.toHaveProperty('min');
  });

  it('sends the value as JSON with the actor from the token only', async () => {
    client.update.mockResolvedValue({
      key: 'REDELIVERY_FEE_VND',
      valueJson: '0',
      version: 3,
    });
    const body = {
      value: 0,
      expectedVersion: 2,
      requestId: REQUEST_ID,
      actor: { userId: '99999999-9999-4999-8999-999999999999' },
    };
    const result = await controller.update(
      ADMIN,
      { key: 'REDELIVERY_FEE_VND' },
      body,
    );
    expect(client.update).toHaveBeenCalledWith({
      actor: { userId: ADMIN.userId },
      key: 'REDELIVERY_FEE_VND',
      valueJson: '0',
      expectedVersion: 2,
      requestId: REQUEST_ID,
    });
    expect(result).toMatchObject({ value: 0, version: 3, min: 0, max: 500000 });
  });

  it('maps the history newest first', async () => {
    client.history.mockResolvedValue({
      items: [
        {
          key: 'ROUTE_MAX_DURATION_HOURS',
          version: 2,
          valueJson: '9',
          status: 'ACTIVE',
          createdAt: '2026-12-10T09:00:00.000Z',
        },
        {
          key: 'ROUTE_MAX_DURATION_HOURS',
          version: 1,
          valueJson: '8.5',
          status: 'INACTIVE',
          effectiveTo: '2026-12-10T09:00:00.000Z',
          createdAt: '2026-12-10T07:00:00.000Z',
        },
      ],
    });
    const result = await controller.history(ADMIN, {
      key: 'ROUTE_MAX_DURATION_HOURS',
    });
    expect(result.map(({ version, value }) => [version, value])).toEqual([
      [2, 9],
      [1, 8.5],
    ]);
  });
});

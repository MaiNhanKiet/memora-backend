import { AUTHORIZATION_METADATA } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { PlatformAuditGrpcClient } from '../../clients/platform-audit-grpc.client';
import { ListAuditLogsQueryDto } from '../dto';
import { AdminAuditController } from './admin-audit.controller';

const ADMIN = { userId: '11111111-1111-4111-8111-111111111111' };

describe('AdminAuditController', () => {
  const listAuditLogs = jest.fn();
  const controller = new AdminAuditController({
    listAuditLogs,
  } as unknown as PlatformAuditGrpcClient);

  beforeEach(() => jest.clearAllMocks());

  it('needs audit.read', () => {
    const handler = Object.getOwnPropertyDescriptor(
      AdminAuditController.prototype,
      'listAuditLogs',
    )!.value as object;
    expect(
      Reflect.getMetadata(AUTHORIZATION_METADATA.PERMISSIONS, handler),
    ).toEqual([PERMISSIONS.AUDIT_READ]);
  });

  it('passes the filters on and opens the changes', async () => {
    listAuditLogs.mockResolvedValue({
      items: [
        {
          id: 'e-1',
          actorUserId: ADMIN.userId,
          action: 'SETTING_CHANGED',
          entityType: 'settings',
          changesJson: '{"deposit_percent":[50,40]}',
          ipAddress: '203.0.113.10',
          createdAt: '2026-12-27T08:00:00.000Z',
        },
        {
          id: 'e-2',
          action: 'LOGIN_SUCCEEDED',
          entityType: 'users',
          entityId: 'u-1',
          createdAt: '2026-12-27T07:00:00.000Z',
        },
      ],
      total: 2,
      page: 1,
      limit: 20,
      totalPages: 1,
    });

    const result = await controller.listAuditLogs(
      {
        entityType: 'settings',
        field: 'deposit_percent',
        page: 1,
        limit: 20,
      },
      ADMIN,
    );

    expect(listAuditLogs).toHaveBeenCalledWith({
      actor: { userId: ADMIN.userId },
      entityType: 'settings',
      field: 'deposit_percent',
      page: 1,
      limit: 20,
    });
    expect(result.items[0].changes).toEqual({ deposit_percent: [50, 40] });
    expect(result.items[1].changes).toBeUndefined();
    expect(result.items[1].actorUserId).toBeUndefined();
    expect(result.meta).toEqual({
      page: 1,
      limit: 20,
      total: 2,
      totalPages: 1,
    });
  });

  it.each([
    [{ entityType: 'settings', field: 'deposit_percent' }, []],
    [{ entityType: "users' OR 1=1" }, ['entityType']],
    [{ field: 'a.b' }, ['field']],
    [{ action: 'role assigned' }, ['action']],
    [{ actorUserId: 'me' }, ['actorUserId']],
    [{ fromDate: 'yesterday' }, ['fromDate']],
    [{ limit: '101' }, ['limit']],
  ])('checks the query %j', (query, wrong) => {
    const errors = validateSync(plainToInstance(ListAuditLogsQueryDto, query));
    expect(errors.map(({ property }) => property)).toEqual(wrong);
  });
});

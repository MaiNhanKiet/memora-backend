import { USER_ID, accountUser } from '../../../test/user.fixture';
import type { RolePermissionRepository } from '../../repositories/role-permission.repository';
import type { UserRoleRepository } from '../../repositories/user-role.repository';
import type { UserRepository } from '../../repositories/user.repository';
import { AuthorizationService } from './authorization.service';

function setup(status: string) {
  return new AuthorizationService(
    {
      findById: () => Promise.resolve(accountUser({ status })),
    } as unknown as UserRepository,
    {
      findRolesByUserId: () =>
        Promise.resolve([{ id: 'r', code: 'MANAGER', name: 'Manager' }]),
    } as unknown as UserRoleRepository,
    {
      findPermissionsByRoleIds: () =>
        Promise.resolve([{ code: 'order.manage' }, { code: 'order.read' }]),
    } as unknown as RolePermissionRepository,
  );
}

describe('AuthorizationService', () => {
  it('needs every permission and any role', async () => {
    const service = setup('ACTIVE');

    await expect(
      service.hasAllPermissions(USER_ID, ['order.read', 'order.manage']),
    ).resolves.toBe(true);
    await expect(
      service.hasAllPermissions(USER_ID, ['order.read', 'user.manage']),
    ).resolves.toBe(false);
    await expect(service.hasAllPermissions(USER_ID, [])).resolves.toBe(false);
    await expect(
      service.hasAnyRole(USER_ID, ['ADMIN', 'MANAGER']),
    ).resolves.toBe(true);
  });

  it.each(['LOCKED', 'INACTIVE'])(
    'gives a user who is %s nothing, whatever the tables say',
    async (status) => {
      await expect(
        setup(status).getEffectiveAuthorization(USER_ID),
      ).resolves.toEqual({ roles: [], roleCodes: [], permissionCodes: [] });
    },
  );
});

import { ConflictException, NotFoundException } from '@nestjs/common';
import { ROLE_ID, USER_ID, accountUser } from '../../../test/user.fixture';
import { uniqueViolation } from '../../../test/unique-violation.fixture';
import type { PermissionRepository } from '../../repositories/permission.repository';
import type { RolePermissionRepository } from '../../repositories/role-permission.repository';
import type { RoleRepository } from '../../repositories/role.repository';
import type { UserRepository } from '../../repositories/user.repository';
import type { SecurityAuditService } from '../auth/security-audit.service';
import type { AuthorizationService } from '../authorization/authorization.service';
import { CatalogAdminService } from './catalog-admin.service';

function setup() {
  const rolePermissions = {
    grant: jest.fn().mockResolvedValue(undefined),
    revoke: jest.fn().mockResolvedValue(true),
  };
  const service = new CatalogAdminService(
    {
      findByCode: (code: string) => Promise.resolve({ id: ROLE_ID, code }),
      findAllOrdered: () =>
        Promise.resolve([
          {
            id: ROLE_ID,
            code: 'ADMIN',
            name: 'Administrator',
            description: null,
          },
        ]),
    } as unknown as RoleRepository,
    {
      findByCode: (code: string) => Promise.resolve({ id: 'p', code }),
      findAllOrdered: () =>
        Promise.resolve([{ id: 'p', code: 'order.read', description: 'Xem' }]),
    } as unknown as PermissionRepository,
    rolePermissions as unknown as RolePermissionRepository,
    {
      findById: jest.fn().mockResolvedValue(accountUser()),
    } as unknown as UserRepository,
    {
      getEffectiveAuthorization: jest.fn().mockResolvedValue({
        roles: [{ code: 'MANAGER', name: 'Manager' }],
        roleCodes: ['MANAGER'],
        permissionCodes: ['order.read'],
      }),
    } as unknown as AuthorizationService,
    { record: jest.fn() } as unknown as SecurityAuditService,
  );
  const change = (roleCode: string, permissionCode: string) => ({
    roleCode,
    permissionCode,
    grantedByUserId: USER_ID,
    revokedByUserId: USER_ID,
  });
  return { service, rolePermissions, change };
}

describe('CatalogAdminService', () => {
  it('lists roles and permissions in the V3 shape', async () => {
    const t = setup();

    await expect(t.service.listRoles()).resolves.toEqual({
      roles: [{ code: 'ADMIN', name: 'Administrator' }],
    });
    await expect(t.service.listPermissions()).resolves.toEqual({
      permissions: [{ code: 'order.read', description: 'Xem' }],
    });
  });

  it('returns the account type and the role names of a user', async () => {
    await expect(
      setup().service.getUserAuthorization(USER_ID),
    ).resolves.toEqual({
      userId: USER_ID,
      status: 'ACTIVE',
      accountType: 'REGISTERED',
      roles: [{ code: 'MANAGER', name: 'Manager' }],
      roleCodes: ['MANAGER'],
      permissionCodes: ['order.read'],
    });
  });

  it('never takes role.manage from ADMIN', async () => {
    const t = setup();

    await expect(
      t.service.revokeRolePermission(t.change('ADMIN', 'role.manage')),
    ).rejects.toEqual(
      new ConflictException('ADMIN_PERMISSION_PROTECTED:role.manage'),
    );
    expect(t.rolePermissions.revoke).not.toHaveBeenCalled();
  });

  it.each([
    'user.manage',
    'role.manage',
    'audit.read',
    'order.read',
    'claim.intake',
  ])('never gives %s to CUSTOMER', async (code) => {
    const t = setup();

    await expect(
      t.service.grantRolePermission(t.change('CUSTOMER', code)),
    ).rejects.toEqual(
      new ConflictException(`CUSTOMER_PERMISSION_FORBIDDEN:${code}`),
    );
    expect(t.rolePermissions.grant).not.toHaveBeenCalled();
  });

  it('409 for a grant that exists and 404 for one that does not', async () => {
    const t = setup();
    t.rolePermissions.grant.mockRejectedValue(
      uniqueViolation('role_permissions_pkey'),
    );
    t.rolePermissions.revoke.mockResolvedValue(false);

    await expect(
      t.service.grantRolePermission(t.change('MANAGER', 'order.read')),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      t.service.revokeRolePermission(t.change('MANAGER', 'quote.assess')),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

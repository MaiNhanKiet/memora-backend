import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { GUEST_ID, ROLE_ID, USER_ID } from '../../../test/user.fixture';
import { uniqueViolation } from '../../../test/unique-violation.fixture';
import type { PrismaService } from '../../persistence/prisma/prisma.service';
import type { RoleRepository } from '../../repositories/role.repository';
import type { UserRoleRepository } from '../../repositories/user-role.repository';
import type { SecurityAuditService } from '../auth/security-audit.service';
import { IamAdminPolicyService } from './iam-admin-policy.service';
import { UserRoleAdminService } from './user-role-admin.service';

const ADMIN_ID = '44444444-4444-4444-8444-444444444444';

function setup(input: { accountType?: string; activeAdmins?: number } = {}) {
  const tx = {
    $queryRaw: jest
      .fn()
      .mockResolvedValue(
        input.accountType === undefined
          ? []
          : [{ accountType: input.accountType }],
      ),
    $executeRawUnsafe: jest.fn(),
    userRole: {
      create: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    user: {
      count: jest.fn((query: { where: { id?: string } }) =>
        Promise.resolve(
          query.where.id === undefined ? (input.activeAdmins ?? 2) : 1,
        ),
      ),
    },
  };
  const userRoles = {
    findRolesByUserId: jest.fn().mockResolvedValue([{ code: 'ADMIN' }]),
  };
  const roles = {
    findByCode: jest.fn((code: string) =>
      Promise.resolve(code === 'UNKNOWN' ? null : { id: ROLE_ID, code }),
    ),
  };
  const audit = { record: jest.fn() };
  const service = new UserRoleAdminService(
    roles as unknown as RoleRepository,
    userRoles as unknown as UserRoleRepository,
    new IamAdminPolicyService(),
    {
      $transaction: (run: (client: typeof tx) => unknown) => run(tx),
    } as unknown as PrismaService,
    audit as unknown as SecurityAuditService,
  );
  const assign = (roleCode: string, userId = USER_ID) =>
    service.assignUserRole({ userId, roleCode, assignedByUserId: ADMIN_ID });
  const revoke = (roleCode: string, userId = USER_ID) =>
    service.revokeUserRole({ userId, roleCode, actorUserId: ADMIN_ID });
  return { assign, revoke, tx, userRoles, audit };
}

describe('UserRoleAdminService.assignUserRole', () => {
  it('writes the role and returns the user and the code', async () => {
    const t = setup({ accountType: 'REGISTERED' });

    await expect(t.assign('MANAGER')).resolves.toEqual({
      userId: USER_ID,
      roleCode: 'MANAGER',
    });
    expect(t.tx.userRole.create).toHaveBeenCalledWith({
      data: { userId: USER_ID, roleId: ROLE_ID },
    });
    expect(t.audit.record).toHaveBeenCalled();
  });

  it('409 GUEST_CANNOT_HAVE_ROLE for a guest', async () => {
    const t = setup({ accountType: 'GUEST' });

    await expect(t.assign('MANAGER', GUEST_ID)).rejects.toEqual(
      new ConflictException('GUEST_CANNOT_HAVE_ROLE'),
    );
    expect(t.tx.userRole.create).not.toHaveBeenCalled();
    expect(t.audit.record).not.toHaveBeenCalled();
  });

  it('404 for an unknown user or role', async () => {
    await expect(setup().assign('MANAGER')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      setup({ accountType: 'REGISTERED' }).assign('UNKNOWN'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('409 when the user already has the role', async () => {
    const t = setup({ accountType: 'REGISTERED' });
    t.tx.userRole.create.mockRejectedValue(uniqueViolation('user_roles_pkey'));

    await expect(t.assign('MANAGER')).rejects.toBeInstanceOf(ConflictException);
  });

  it('403 for CUSTOMER by hand, and for ADMIN by somebody who is not an Admin', async () => {
    const t = setup({ accountType: 'REGISTERED' });
    await expect(t.assign('CUSTOMER')).rejects.toEqual(
      new ForbiddenException('CUSTOMER_ROLE_NOT_MANUAL'),
    );
    t.userRoles.findRolesByUserId.mockResolvedValue([{ code: 'MANAGER' }]);
    await expect(t.assign('ADMIN')).rejects.toEqual(
      new ForbiddenException('ADMIN_ROLE_REQUIRED'),
    );
  });
});

describe('UserRoleAdminService.revokeUserRole', () => {
  it('deletes the row and returns the user and the code', async () => {
    const t = setup();

    await expect(t.revoke('MANAGER')).resolves.toEqual({
      userId: USER_ID,
      roleCode: 'MANAGER',
    });
    expect(t.tx.userRole.deleteMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, roleId: ROLE_ID },
    });
  });

  it('404 when the user lacks the role', async () => {
    const t = setup();
    t.tx.userRole.deleteMany.mockResolvedValue({ count: 0 });

    await expect(t.revoke('MANAGER')).rejects.toBeInstanceOf(NotFoundException);
    expect(t.audit.record).not.toHaveBeenCalled();
  });

  it('409 LAST_ACTIVE_ADMIN keeps the last active Admin', async () => {
    const t = setup({ activeAdmins: 1 });

    await expect(t.revoke('ADMIN')).rejects.toEqual(
      new ConflictException('LAST_ACTIVE_ADMIN'),
    );
    expect(t.tx.userRole.deleteMany).not.toHaveBeenCalled();
  });

  it('403 for the own account and for CUSTOMER', async () => {
    const t = setup();
    await expect(t.revoke('MANAGER', ADMIN_ID)).rejects.toEqual(
      new ForbiddenException('CANNOT_REVOKE_OWN_ROLE'),
    );
    await expect(t.revoke('CUSTOMER')).rejects.toEqual(
      new ForbiddenException('CUSTOMER_ROLE_NOT_MANUAL'),
    );
  });
});

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticationService } from '../auth/authentication.service';
import type { PasswordHasher } from '../auth/password-hasher';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import type { SecurityAuditService } from '../auth/security-audit.service';
import type { PrismaService } from '../../persistence/prisma/prisma.service';
import type { RoleRepository } from '../../repositories/role.repository';
import type { IamAdminPolicyService } from './iam-admin-policy.service';
import { UserAdminService } from './user-admin.service';
import { buildUserListWhere } from '../../repositories/user.repository';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const STAFF = '22222222-2222-4222-8222-222222222222';

function setup(accountType: string | null, exists = true) {
  const users = {
    findById: jest.fn(() => Promise.resolve(exists ? { id: STAFF } : null)),
    findAccountTypeById: jest.fn(() => Promise.resolve(accountType)),
    updateById: jest.fn(() => Promise.resolve(undefined)),
  };
  const hasher = { hash: jest.fn((v: string) => Promise.resolve(`h:${v}`)) };
  const authentication = { logoutAll: jest.fn(() => Promise.resolve()) };
  const audit = { record: jest.fn() };
  const service = new UserAdminService(
    users as never,
    {} as RoleRepository,
    authentication as unknown as AuthenticationService,
    hasher as unknown as PasswordHasher,
    {} as IamAdminPolicyService,
    {} as PrismaService,
    audit as unknown as SecurityAuditService,
  );
  return { service, users, hasher, authentication, audit };
}

describe('UserAdminService.resetUserPassword', () => {
  it('sets a random temporary password, records the audit and revokes every session', async () => {
    const t = setup('STAFF');
    const result = await t.service.resetUserPassword({
      userId: STAFF,
      actorUserId: ADMIN,
    });
    expect(result.userId).toBe(STAFF);
    expect(result.temporaryPassword.length).toBeGreaterThanOrEqual(20);
    expect(t.users.updateById).toHaveBeenCalledWith(STAFF, {
      passwordHash: `h:${result.temporaryPassword}`,
    });
    expect(t.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: STAFF,
        action: SECURITY_AUDIT_ACTION.PASSWORD_CHANGED,
        actorUserId: ADMIN,
      }),
    );
    // The audit never carries the password.
    expect(JSON.stringify(t.audit.record.mock.calls)).not.toContain(
      result.temporaryPassword,
    );
    expect(t.authentication.logoutAll).toHaveBeenCalledWith(STAFF);
    const second = await setup('STAFF').service.resetUserPassword({
      userId: STAFF,
      actorUserId: ADMIN,
    });
    expect(second.temporaryPassword).not.toBe(result.temporaryPassword);
  });

  it('refuses the caller own account', async () => {
    const t = setup('STAFF');
    await expect(
      t.service.resetUserPassword({ userId: ADMIN, actorUserId: ADMIN }),
    ).rejects.toThrow(ForbiddenException);
    expect(t.users.updateById).not.toHaveBeenCalled();
  });

  it('refuses customers and former staff, and unknown users', async () => {
    for (const type of ['CUSTOMER', 'FORMER_STAFF']) {
      const t = setup(type);
      await expect(
        t.service.resetUserPassword({ userId: STAFF, actorUserId: ADMIN }),
      ).rejects.toThrow(ConflictException);
      expect(t.users.updateById).not.toHaveBeenCalled();
      expect(t.authentication.logoutAll).not.toHaveBeenCalled();
    }
    await expect(
      setup('STAFF', false).service.resetUserPassword({
        userId: STAFF,
        actorUserId: ADMIN,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});

// Courier picker (2026-12-11): ListUsers can keep only the holders of one active role.
describe('UserAdminService.listUsers role filter', () => {
  it('passes a valid role code to the query and rejects a malformed one', async () => {
    const users = {
      findManyPaginated: jest.fn(() => Promise.resolve({ rows: [], total: 0 })),
    };
    const service = new UserAdminService(
      users as never,
      {} as RoleRepository,
      {} as AuthenticationService,
      {} as PasswordHasher,
      {} as IamAdminPolicyService,
      {} as PrismaService,
      {} as SecurityAuditService,
    );
    await service.listUsers({ status: 'ACTIVE', roleCode: 'DELIVERY_STAFF' });
    expect(users.findManyPaginated).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ACTIVE', roleCode: 'DELIVERY_STAFF' }),
    );
    await expect(
      service.listUsers({ roleCode: "x' OR 1=1" }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('builds an active role condition next to the account type', () => {
    expect(
      buildUserListWhere({ accountType: 'STAFF', roleCode: 'DELIVERY_STAFF' })
        .AND,
    ).toEqual([
      expect.anything(),
      {
        userRoles: {
          some: { revokedAt: null, role: { code: 'DELIVERY_STAFF' } },
        },
      },
    ]);
    expect(buildUserListWhere({}).AND).toBeUndefined();
  });
});

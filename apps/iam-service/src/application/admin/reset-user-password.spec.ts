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
import type { RedisPurposeTokenStore } from '../../persistence/redis/purpose-token.store';
import type { RoleRepository } from '../../repositories/role.repository';
import { IamAdminPolicyService } from './iam-admin-policy.service';
import { UserAdminService } from './user-admin.service';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const STAFF = '22222222-2222-4222-8222-222222222222';

function withRoles(id: string, codes: readonly string[]) {
  return { id, userRoles: codes.map((code) => ({ role: { code } })) };
}

function setup(
  isStaff: boolean,
  exists = true,
  roles: { target?: string[]; actor?: string[] } = {},
) {
  const target = roles.target ?? (isStaff ? ['MANAGER'] : ['CUSTOMER']);
  const users = {
    findByIdWithRoleCodes: jest.fn((id: string) =>
      Promise.resolve(
        id === ADMIN
          ? withRoles(ADMIN, roles.actor ?? ['ADMIN'])
          : exists
            ? withRoles(STAFF, target)
            : null,
      ),
    ),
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
    new IamAdminPolicyService(),
    {} as PrismaService,
    audit as unknown as SecurityAuditService,
    {} as RedisPurposeTokenStore,
  );
  return { service, users, hasher, authentication, audit };
}

describe('UserAdminService.resetUserPassword', () => {
  it('sets a random temporary password, records the audit and revokes every session', async () => {
    const t = setup(true);
    const result = await t.service.resetUserPassword({
      userId: STAFF,
      actorUserId: ADMIN,
    });
    expect(result.userId).toBe(STAFF);
    const temporaryPassword = result.temporaryPassword ?? '';
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(20);
    expect(t.users.updateById).toHaveBeenCalledWith(STAFF, {
      passwordHash: `h:${temporaryPassword}`,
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
      temporaryPassword,
    );
    expect(t.authentication.logoutAll).toHaveBeenCalledWith(STAFF);
    const second = await setup(true).service.resetUserPassword({
      userId: STAFF,
      actorUserId: ADMIN,
    });
    expect(second.temporaryPassword).not.toBe(temporaryPassword);
  });

  it('uses the password the Admin chose and does not send it back', async () => {
    const t = setup(true);
    const input = { userId: STAFF, actorUserId: ADMIN };
    await expect(
      t.service.resetUserPassword({ ...input, password: 'CorrectHorse1!' }),
    ).resolves.toEqual({ userId: STAFF });
    expect(t.users.updateById).toHaveBeenCalledWith(STAFF, {
      passwordHash: 'h:CorrectHorse1!',
    });
    expect(t.authentication.logoutAll).toHaveBeenCalledWith(STAFF);
    await expect(
      t.service.resetUserPassword({ ...input, password: 'too-weak' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(t.users.updateById).toHaveBeenCalledTimes(1);
  });

  it('refuses the caller own account', async () => {
    const t = setup(true);
    await expect(
      t.service.resetUserPassword({ userId: ADMIN, actorUserId: ADMIN }),
    ).rejects.toEqual(new ForbiddenException('CANNOT_MANAGE_OWN_ACCOUNT'));
    expect(t.users.updateById).not.toHaveBeenCalled();
  });

  it('refuses a user without a staff role, and an unknown user', async () => {
    const t = setup(false);
    await expect(
      t.service.resetUserPassword({ userId: STAFF, actorUserId: ADMIN }),
    ).rejects.toEqual(new ConflictException('STAFF_ACCOUNT_REQUIRED'));
    expect(t.users.updateById).not.toHaveBeenCalled();
    expect(t.authentication.logoutAll).not.toHaveBeenCalled();
    await expect(
      setup(true, false).service.resetUserPassword({
        userId: STAFF,
        actorUserId: ADMIN,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('gives the new password of an Admin only to a caller with the ADMIN role', async () => {
    const input = { userId: STAFF, actorUserId: ADMIN };
    const refused = setup(true, true, {
      target: ['ADMIN'],
      actor: ['MANAGER'],
    });
    await expect(refused.service.resetUserPassword(input)).rejects.toEqual(
      new ForbiddenException('ADMIN_ROLE_REQUIRED'),
    );
    expect(refused.users.updateById).not.toHaveBeenCalled();

    const allowed = setup(true, true, { target: ['ADMIN'] });
    await expect(
      allowed.service.resetUserPassword(input),
    ).resolves.toMatchObject({ userId: STAFF });
  });
});

// Courier picker (2026-12-11): ListUsers can keep only the holders of one role.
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
      {} as RedisPurposeTokenStore,
    );
    await service.listUsers({ status: 'ACTIVE', roleCode: 'DELIVERY_STAFF' });
    expect(users.findManyPaginated).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ACTIVE', roleCode: 'DELIVERY_STAFF' }),
    );
    await expect(
      service.listUsers({ roleCode: "x' OR 1=1" }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

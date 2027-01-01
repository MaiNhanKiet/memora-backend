import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  ROLE_ID,
  USER_ID,
  accountUser,
  guestUser,
} from '../../../test/user.fixture';
import { uniqueViolation } from '../../../test/unique-violation.fixture';
import type { PrismaService } from '../../persistence/prisma/prisma.service';
import type { RedisPurposeTokenStore } from '../../persistence/redis/purpose-token.store';
import type { RoleRepository } from '../../repositories/role.repository';
import type { UserRepository } from '../../repositories/user.repository';
import type { AuthenticationService } from '../auth/authentication.service';
import type { PasswordHasher } from '../auth/password-hasher';
import type { SecurityAuditService } from '../auth/security-audit.service';
import type { IamAdminPolicyService } from './iam-admin-policy.service';
import { UserAdminService } from './user-admin.service';

const ADMIN_ID = '44444444-4444-4444-8444-444444444444';

function setup(user = accountUser(), roleCodes = ['MANAGER', 'CUSTOMER']) {
  const tx = {
    $executeRawUnsafe: jest.fn(),
    $queryRaw: jest.fn(),
    user: {
      findUnique: jest.fn().mockResolvedValue(user),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const users = {
    findById: jest.fn().mockResolvedValue(user),
    findByIdWithRoleCodes: jest.fn().mockResolvedValue({
      ...user,
      userRoles: roleCodes.map((code) => ({ role: { code } })),
    }),
    findManyPaginated: jest.fn().mockResolvedValue({ rows: [], total: 0 }),
    findByVerifiedEmail: jest.fn().mockResolvedValue(null),
    createAccount: jest.fn().mockResolvedValue(user),
    updateById: jest.fn().mockResolvedValue(user),
  };
  const authentication = { logoutAll: jest.fn() };
  const purposeTokens = { revokeForUser: jest.fn() };
  const audit = { record: jest.fn() };
  const hash = jest.fn((_password: string) => Promise.resolve('hash'));
  const policy = {
    assertCanRemoveActiveAdminFromUser: jest.fn(),
    assertCanManageRole: jest.fn(),
    assertNotOwnAccount: jest.fn(),
  };
  const service = new UserAdminService(
    users as unknown as UserRepository,
    {
      findByCode: jest.fn().mockResolvedValue({ id: ROLE_ID, code: 'MANAGER' }),
    } as unknown as RoleRepository,
    authentication as unknown as AuthenticationService,
    { hash } as unknown as PasswordHasher,
    policy as unknown as IamAdminPolicyService,
    {
      $transaction: (run: (client: typeof tx) => unknown) => run(tx),
    } as unknown as PrismaService,
    audit as unknown as SecurityAuditService,
    purposeTokens as unknown as RedisPurposeTokenStore,
  );
  return {
    service,
    users,
    authentication,
    policy,
    tx,
    purposeTokens,
    audit,
    hash,
  };
}

describe('UserAdminService V3 rules', () => {
  it('passes accountType, isStaff and the phone form of q to the query', async () => {
    const t = setup();

    await t.service.listUsers({
      query: '0912',
      accountType: 'GUEST',
      isStaff: false,
    });

    expect(t.users.findManyPaginated).toHaveBeenCalledWith({
      query: '0912',
      phoneQuery: '+84912',
      accountType: 'GUEST',
      isStaff: false,
      skip: 0,
      take: 10,
    });
  });

  it('refuses the account types and the status of the old model', async () => {
    const t = setup();

    await expect(t.service.listUsers({ accountType: 'STAFF' })).rejects.toThrow(
      'Account type is invalid',
    );
    await expect(
      t.service.updateUserStatus({
        userId: USER_ID,
        status: 'DISABLED',
        actorUserId: ADMIN_ID,
      }),
    ).rejects.toThrow('Status is invalid');
  });

  it('returns one user with sorted role codes and never a hash or google_sub', async () => {
    const t = setup(accountUser({ googleSub: 'google-subject' }));

    const user = await t.service.getUser(USER_ID);

    expect(user).toMatchObject({
      hasPassword: true,
      googleLinked: true,
      roleCodes: ['CUSTOMER', 'MANAGER'],
    });
    expect(JSON.stringify(user)).not.toMatch(/stored-hash|google-subject/);
  });

  it('404 for an unknown user', async () => {
    const t = setup();
    t.users.findByIdWithRoleCodes.mockResolvedValue(null);

    await expect(t.service.getUser(USER_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it.each(['INACTIVE', 'LOCKED'])(
    '%s ends every session and checks the last Admin',
    async (status) => {
      const t = setup();

      await t.service.updateUserStatus({
        userId: USER_ID,
        status,
        actorUserId: ADMIN_ID,
      });

      expect(t.policy.assertCanRemoveActiveAdminFromUser).toHaveBeenCalled();
      expect(t.authentication.logoutAll).toHaveBeenCalledWith(USER_ID);
    },
  );

  it.each(['LOCKED', 'ACTIVE'])(
    '%s on an Admin needs the ADMIN role, and never works on the own account',
    async (status) => {
      const input = { userId: USER_ID, status, actorUserId: ADMIN_ID };
      const admin = setup(accountUser(), ['ADMIN']);
      admin.policy.assertCanManageRole.mockImplementation(() => {
        throw new ForbiddenException('ADMIN_ROLE_REQUIRED');
      });
      await expect(admin.service.updateUserStatus(input)).rejects.toEqual(
        new ForbiddenException('ADMIN_ROLE_REQUIRED'),
      );
      expect(admin.tx.user.update).not.toHaveBeenCalled();

      const own = setup();
      own.policy.assertNotOwnAccount.mockImplementation(() => {
        throw new ForbiddenException('CANNOT_MANAGE_OWN_ACCOUNT');
      });
      await expect(own.service.updateUserStatus(input)).rejects.toEqual(
        new ForbiddenException('CANNOT_MANAGE_OWN_ACCOUNT'),
      );
      expect(own.authentication.logoutAll).not.toHaveBeenCalled();
    },
  );

  it('ACTIVE ends no session', async () => {
    const t = setup(accountUser({ status: 'LOCKED' }));

    await t.service.updateUserStatus({
      userId: USER_ID,
      status: 'ACTIVE',
      actorUserId: ADMIN_ID,
    });

    expect(t.authentication.logoutAll).not.toHaveBeenCalled();
  });

  it('can lock a guest', async () => {
    const guest = guestUser();
    const t = setup(guest);

    await expect(
      t.service.updateUserStatus({
        userId: guest.id,
        status: 'LOCKED',
        actorUserId: ADMIN_ID,
      }),
    ).resolves.toEqual({ userId: guest.id, status: 'LOCKED' });
  });

  it('409 STATUS_CHANGED when the status is not the one the client saw', async () => {
    const t = setup(accountUser({ status: 'INACTIVE' }));
    t.tx.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      t.service.updateUserStatus({
        userId: USER_ID,
        status: 'LOCKED',
        expectedStatus: 'ACTIVE',
        actorUserId: ADMIN_ID,
      }),
    ).rejects.toEqual(new ConflictException('STATUS_CHANGED:INACTIVE'));
  });

  it('provisions staff with a lower-case email and one role', async () => {
    const t = setup();

    await t.service.provisionUser({
      email: 'Boss@Example.test',
      fullName: ' The  Boss ',
      roleCode: 'MANAGER',
      createdByUserId: ADMIN_ID,
    });

    expect(t.users.createAccount).toHaveBeenCalledWith(
      {
        email: 'boss@example.test',
        fullName: 'The Boss',
        passwordHash: 'hash',
      },
      ROLE_ID,
    );
  });

  it('uses the password the Admin chose and does not send it back', async () => {
    const input = {
      email: 'boss@example.test',
      fullName: 'Boss',
      roleCode: 'MANAGER',
      createdByUserId: ADMIN_ID,
    };
    const t = setup();

    const chosen = await t.service.provisionUser({
      ...input,
      password: 'CorrectHorse1!',
    });
    expect(chosen).not.toHaveProperty('initialPassword');
    expect(t.hash).toHaveBeenLastCalledWith('CorrectHorse1!');

    const generated = await t.service.provisionUser(input);
    expect(generated.initialPassword).toHaveLength(24);
    expect(t.hash).toHaveBeenLastCalledWith(generated.initialPassword);

    await expect(
      t.service.provisionUser({ ...input, password: 'too-weak' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(t.users.createAccount).toHaveBeenCalledTimes(2);
  });

  it('creates an Admin only for a caller with the ADMIN role', async () => {
    const t = setup();
    t.policy.assertCanManageRole.mockImplementation(() => {
      throw new ForbiddenException('ADMIN_ROLE_REQUIRED');
    });

    await expect(
      t.service.provisionUser({
        email: 'boss@example.test',
        fullName: 'Boss',
        roleCode: 'ADMIN',
        createdByUserId: ADMIN_ID,
      }),
    ).rejects.toEqual(new ForbiddenException('ADMIN_ROLE_REQUIRED'));
    expect(t.policy.assertCanManageRole).toHaveBeenCalledWith('ADMIN', [
      'CUSTOMER',
      'MANAGER',
    ]);
    expect(t.users.createAccount).not.toHaveBeenCalled();
  });

  it('409 when the email is taken, before or during the write', async () => {
    const input = {
      email: 'boss@example.test',
      fullName: 'Boss',
      roleCode: 'MANAGER',
      createdByUserId: ADMIN_ID,
    };
    const taken = setup();
    taken.users.findByVerifiedEmail.mockResolvedValue(accountUser());
    await expect(taken.service.provisionUser(input)).rejects.toEqual(
      new ConflictException('Email already in use'),
    );

    const raced = setup();
    raced.users.createAccount.mockRejectedValue(
      uniqueViolation('users_email_verified_uq'),
    );
    await expect(raced.service.provisionUser(input)).rejects.toEqual(
      new ConflictException('Email already in use'),
    );
  });
});

describe('UserAdminService.updateUser', () => {
  const input = { userId: USER_ID, actorUserId: ADMIN_ID };

  it('changes the name without ending a session', async () => {
    const t = setup();

    await t.service.updateUser({ ...input, fullName: '  Nguyen   An ' });

    expect(t.users.updateById).toHaveBeenCalledWith(USER_ID, {
      fullName: 'Nguyen An',
    });
    expect(t.authentication.logoutAll).not.toHaveBeenCalled();
    expect(t.audit.record).toHaveBeenCalledWith({
      userId: USER_ID,
      action: 'USER_PROFILE_UPDATED',
      actorUserId: ADMIN_ID,
      changes: { changed: ['fullName'] },
    });
  });

  it('a new email is verified and takes everything from the old mailbox first', async () => {
    const t = setup();

    await t.service.updateUser({ ...input, email: 'New@Example.test' });

    expect(t.users.updateById).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        email: 'new@example.test',
        emailVerifiedAt: expect.any(Date) as Date,
      }),
    );
    expect(t.purposeTokens.revokeForUser).toHaveBeenCalledWith(
      'password-reset',
      USER_ID,
    );
    expect(t.authentication.logoutAll).toHaveBeenCalledWith(USER_ID);
    expect(t.authentication.logoutAll.mock.invocationCallOrder[0]).toBeLessThan(
      t.users.updateById.mock.invocationCallOrder[0],
    );
    expect(JSON.stringify(t.audit.record.mock.calls)).not.toContain('@');
  });

  it('writes nothing when nothing changes, and refuses an empty request', async () => {
    const user = accountUser();
    const t = setup(user);

    await t.service.updateUser({
      ...input,
      fullName: user.fullName,
      email: user.email ?? '',
    });
    await expect(t.service.updateUser(input)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    expect(t.users.updateById).not.toHaveBeenCalled();
    expect(t.authentication.logoutAll).not.toHaveBeenCalled();
    expect(t.audit.record).not.toHaveBeenCalled();
  });

  it('409 when the email is taken, before or during the write', async () => {
    const taken = setup();
    taken.users.findByVerifiedEmail.mockResolvedValue(
      accountUser({ id: ADMIN_ID }),
    );
    const raced = setup();
    raced.users.updateById.mockRejectedValue(
      uniqueViolation('users_email_verified_uq'),
    );

    for (const t of [taken, raced]) {
      await expect(
        t.service.updateUser({ ...input, email: 'new@example.test' }),
      ).rejects.toEqual(new ConflictException('Email already in use'));
      expect(t.audit.record).not.toHaveBeenCalled();
    }
    expect(taken.authentication.logoutAll).not.toHaveBeenCalled();
  });

  it('works on staff only, and on an Admin only for a caller with the ADMIN role', async () => {
    const customer = setup(accountUser(), ['CUSTOMER']);
    await expect(
      customer.service.updateUser({ ...input, fullName: 'X' }),
    ).rejects.toEqual(new ConflictException('STAFF_ACCOUNT_REQUIRED'));

    const admin = setup(accountUser(), ['ADMIN']);
    admin.policy.assertCanManageRole.mockImplementation(() => {
      throw new ForbiddenException('ADMIN_ROLE_REQUIRED');
    });
    await expect(
      admin.service.updateUser({ ...input, fullName: 'X' }),
    ).rejects.toEqual(new ForbiddenException('ADMIN_ROLE_REQUIRED'));

    expect(customer.users.updateById).not.toHaveBeenCalled();
    expect(admin.users.updateById).not.toHaveBeenCalled();
  });
});

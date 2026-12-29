import { ConflictException, ForbiddenException } from '@nestjs/common';
import {
  GUEST_ID,
  ROLE_ID,
  USER_ID,
  accountUser,
  guestUser,
} from '../../../test/user.fixture';
import { uniqueViolation } from '../../../test/unique-violation.fixture';
import type { RedisGoogleLinkIntentStore } from '../../persistence/redis/google-link-intent.store';
import type { RoleRepository } from '../../repositories/role.repository';
import type { UserRepository } from '../../repositories/user.repository';
import type { AuthenticationService } from './authentication.service';
import { GoogleAuthService } from './google-auth.service';
import type { GoogleIdTokenVerifier } from './google-id-token.verifier';
import type { PasswordHasher } from './password-hasher';
import type { SecurityAuditService } from './security-audit.service';

const IDENTITY = {
  googleSub: 'google-subject',
  email: 'Ada@Example.test',
  emailVerified: true,
  fullName: 'Ada',
};
const linked = accountUser({ googleSub: IDENTITY.googleSub });

function setup() {
  const users = {
    findById: jest.fn().mockResolvedValue(linked),
    findByGoogleSub: jest.fn().mockResolvedValue(null),
    findByVerifiedEmail: jest.fn().mockResolvedValue(null),
    hasStaffRole: jest.fn().mockResolvedValue(false),
    createAccount: jest.fn().mockResolvedValue(linked),
    upgradeGuest: jest.fn().mockResolvedValue(linked),
    updateById: jest.fn().mockResolvedValue(linked),
  };
  const service = new GoogleAuthService(
    {
      verify: () => Promise.resolve(IDENTITY),
    } as unknown as GoogleIdTokenVerifier,
    users as unknown as UserRepository,
    {
      findByCode: () => Promise.resolve({ id: ROLE_ID }),
    } as unknown as RoleRepository,
    {} as AuthenticationService,
    { verify: () => Promise.resolve(true) } as unknown as PasswordHasher,
    { send: jest.fn() },
    {} as RedisGoogleLinkIntentStore,
    { record: jest.fn() } as unknown as SecurityAuditService,
  );
  return { service, users };
}

describe('GoogleAuthService', () => {
  it('signs in the account with the same google_sub', async () => {
    const t = setup();
    t.users.findByGoogleSub.mockResolvedValue(linked);

    await expect(t.service.resolveGoogleUser('token')).resolves.toBe(linked);
    expect(t.users.createAccount).not.toHaveBeenCalled();
  });

  it('403 STAFF_GOOGLE_LOGIN_FORBIDDEN for staff', async () => {
    const t = setup();
    t.users.findByGoogleSub.mockResolvedValue(linked);
    t.users.hasStaffRole.mockResolvedValue(true);

    await expect(t.service.resolveGoogleUser('token')).rejects.toEqual(
      new ForbiddenException('STAFF_GOOGLE_LOGIN_FORBIDDEN'),
    );
    expect(t.users.updateById).not.toHaveBeenCalled();
  });

  it('never links to an account because the email is the same', async () => {
    const t = setup();
    t.users.findByVerifiedEmail.mockResolvedValue(accountUser());

    await expect(t.service.resolveGoogleUser('token')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(t.users.updateById).not.toHaveBeenCalled();
    expect(t.users.createAccount).not.toHaveBeenCalled();
  });

  it('upgrades the guest who proved the same address, and refuses a locked one', async () => {
    const t = setup();
    t.users.findByVerifiedEmail.mockResolvedValue(guestUser());

    await expect(t.service.resolveGoogleUser('token')).resolves.toBe(linked);
    expect(t.users.createAccount).not.toHaveBeenCalled();
    expect(t.users.upgradeGuest).toHaveBeenCalledWith(
      GUEST_ID,
      expect.objectContaining({ googleSub: IDENTITY.googleSub }),
      ROLE_ID,
    );

    t.users.upgradeGuest.mockResolvedValue(null);
    await expect(t.service.resolveGoogleUser('token')).rejects.toThrow(
      'Unable to sign in',
    );
  });

  it('creates a CUSTOMER account without a password for a new person', async () => {
    const t = setup();

    await t.service.resolveGoogleUser('token');

    expect(t.users.createAccount).toHaveBeenCalledWith(
      {
        email: 'ada@example.test',
        fullName: 'Ada',
        googleSub: IDENTITY.googleSub,
        lastLoginAt: expect.any(Date) as Date,
      },
      ROLE_ID,
    );
  });

  it('two first sign-ins at once end on one account', async () => {
    const t = setup();
    t.users.createAccount.mockRejectedValue(
      uniqueViolation('users_google_sub_key'),
    );
    t.users.findByGoogleSub
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(linked);

    await expect(t.service.resolveGoogleUser('token')).resolves.toBe(linked);
  });

  it('keeps the last sign-in method on unlink', async () => {
    const t = setup();
    t.users.findById.mockResolvedValue(
      accountUser({ googleSub: 'google-subject', passwordHash: null }),
    );

    await expect(
      t.service.unlinkAccount(USER_ID, 'password'),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

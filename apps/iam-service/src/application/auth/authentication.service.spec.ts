import { UnauthorizedException } from '@nestjs/common';
import { USER_ID, accountUser, guestUser } from '../../../test/user.fixture';
import type { UserRepository } from '../../repositories/user.repository';
import type { AuthorizationService } from '../authorization/authorization.service';
import { toPublicUser } from '../users/users.mapper';
import type { UsersService } from '../users/users.service';
import type { AccessTokenService } from './access-token.service';
import { AuthenticationService } from './authentication.service';
import type { PasswordHasher } from './password-hasher';
import type { RefreshTokenService } from './refresh-token.service';
import type { SecurityAuditService } from './security-audit.service';

const SESSION_ID = '55555555-5555-4555-8555-555555555555';
const LOGIN = { email: ' Ada@Example.test', password: 'CorrectHorse1!' };

function setup(user: ReturnType<typeof accountUser> | null) {
  const repository = {
    findByVerifiedEmail: jest.fn().mockResolvedValue(user),
    updateById: jest.fn().mockResolvedValue(user),
  };
  const refreshTokens = {
    createSession: jest.fn().mockResolvedValue({
      sessionId: SESSION_ID,
      refreshToken: 'refresh',
      refreshExpiresInSeconds: 9,
    }),
    rotate: jest.fn().mockResolvedValue({
      sessionId: SESSION_ID,
      userId: USER_ID,
      refreshToken: 'next',
      refreshExpiresInSeconds: 9,
    }),
    logoutAll: jest.fn(),
    isSessionActive: jest.fn().mockResolvedValue(true),
  };
  const passwords = { verify: jest.fn().mockResolvedValue(true) };
  const accessTokens = {
    sign: jest.fn(() => ({ token: 'access', expiresInSeconds: 900 })),
    verify: () => ({ sub: USER_ID, jti: 'jti', sid: SESSION_ID }),
  };
  const service = new AuthenticationService(
    {
      findById: () =>
        Promise.resolve(user === null ? null : toPublicUser(user)),
    } as unknown as UsersService,
    repository as unknown as UserRepository,
    {
      getEffectiveAuthorization: () =>
        Promise.resolve({
          roles: [],
          roleCodes: ['CUSTOMER'],
          permissionCodes: [],
        }),
    } as unknown as AuthorizationService,
    passwords as unknown as PasswordHasher,
    accessTokens as unknown as AccessTokenService,
    refreshTokens as unknown as RefreshTokenService,
    { record: jest.fn() } as unknown as SecurityAuditService,
  );
  return { service, repository, refreshTokens, passwords, accessTokens };
}

describe('AuthenticationService', () => {
  it('signs in with the lower-case verified email', async () => {
    const t = setup(accountUser());

    await expect(t.service.login(LOGIN)).resolves.toMatchObject({
      accessToken: 'access',
      user: { id: USER_ID, hasPassword: true },
    });
    expect(t.repository.findByVerifiedEmail).toHaveBeenCalledWith(
      'ada@example.test',
    );
  });

  it.each([
    ['nobody has the verified email', null],
    ['the account has no password', accountUser({ passwordHash: null })],
    ['the account is locked', accountUser({ status: 'LOCKED' })],
    ['the account is inactive', accountUser({ status: 'INACTIVE' })],
  ])('gives the same 401 when %s', async (_case, user) => {
    const t = setup(user);

    await expect(t.service.login(LOGIN)).rejects.toEqual(
      new UnauthorizedException('Invalid credentials'),
    );
    expect(t.refreshTokens.createSession).not.toHaveBeenCalled();
  });

  it.each([
    ['locked', accountUser({ status: 'LOCKED' })],
    ['inactive', accountUser({ status: 'INACTIVE' })],
    ['a guest', guestUser({ id: USER_ID })],
    ['gone', null],
  ])('refuses the access token of a user who is %s', async (_case, user) => {
    await expect(
      setup(user).service.verifyAccessToken('access'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('ties the access token to its session, at sign-in and at refresh', async () => {
    const t = setup(accountUser());

    await t.service.login(LOGIN);
    await t.service.refresh('refresh');

    expect(t.accessTokens.sign.mock.calls).toEqual([
      [USER_ID, SESSION_ID],
      [USER_ID, SESSION_ID],
    ]);
  });

  it('refuses an access token whose session has ended', async () => {
    const t = setup(accountUser());
    await expect(t.service.verifyAccessToken('access')).resolves.toMatchObject({
      user: { id: USER_ID },
    });

    t.refreshTokens.isSessionActive.mockResolvedValue(false);

    await expect(t.service.verifyAccessToken('access')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(t.refreshTokens.isSessionActive).toHaveBeenCalledWith(
      SESSION_ID,
      USER_ID,
    );
  });

  it('ends every session when a locked user refreshes', async () => {
    const t = setup(accountUser({ status: 'LOCKED' }));

    await expect(t.service.refresh('refresh')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(t.refreshTokens.logoutAll).toHaveBeenCalledWith(USER_ID);
  });
});

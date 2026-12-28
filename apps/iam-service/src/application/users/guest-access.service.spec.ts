import { UnauthorizedException } from '@nestjs/common';
import { GUEST_ID, accountUser, guestUser } from '../../../test/user.fixture';
import type { RedisGuestAccessStore } from '../../persistence/redis/guest-access.store';
import type { UserRepository } from '../../repositories/user.repository';
import { GuestAccessService } from './guest-access.service';

const TOKEN = `ga_${'a'.repeat(43)}`;

function setup(guest: ReturnType<typeof guestUser> | null) {
  const store = {
    getAccess: jest.fn().mockResolvedValue({
      guestUserId: GUEST_ID,
      scope: 'guest',
      expiresAtMs: Date.now() + 60_000,
    }),
    deleteAccessForGuest: jest.fn().mockResolvedValue(undefined),
  };
  const users = { findById: jest.fn().mockResolvedValue(guest) };
  return {
    store,
    users,
    service: new GuestAccessService(
      store as unknown as RedisGuestAccessStore,
      users as unknown as UserRepository,
    ),
  };
}

describe('GuestAccessService.validateAccessToken', () => {
  it('accepts the token of an active guest', async () => {
    const t = setup(guestUser());

    await expect(t.service.validateAccessToken(TOKEN)).resolves.toMatchObject({
      guestUserId: GUEST_ID,
    });
  });

  it.each([
    ['locked', guestUser({ status: 'LOCKED' })],
    ['inactive', guestUser({ status: 'INACTIVE' })],
    ['upgraded to an account', accountUser({ id: GUEST_ID })],
    ['merged and deleted', null],
  ])('refuses the token of a guest that was %s', async (_case, guest) => {
    await expect(
      setup(guest).service.validateAccessToken(TOKEN),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses a malformed or expired token without reading the user', async () => {
    const t = setup(guestUser());
    await expect(t.service.validateAccessToken('')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    t.store.getAccess.mockResolvedValue({
      guestUserId: GUEST_ID,
      scope: 'guest',
      expiresAtMs: Date.now() - 1,
    });
    await expect(t.service.validateAccessToken(TOKEN)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(t.users.findById).not.toHaveBeenCalled();
  });

  it('never fails the caller when the Redis cleanup fails', async () => {
    const t = setup(guestUser());
    t.store.deleteAccessForGuest.mockRejectedValue(new Error('redis is down'));

    await expect(
      t.service.revokeAccessForGuest(GUEST_ID),
    ).resolves.toBeUndefined();
  });
});

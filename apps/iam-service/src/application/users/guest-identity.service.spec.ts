import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import {
  GUEST_ID,
  PHONE,
  accountUser,
  guestUser,
} from '../../../test/user.fixture';
import type { UserRepository } from '../../repositories/user.repository';
import type { PhoneProofService } from '../auth/phone-proof.service';
import type { GuestAccessService } from './guest-access.service';
import { GuestIdentityService } from './guest-identity.service';

const REQUEST = { firebaseIdToken: 'token', clientIp: '203.0.113.9' };

function setup(owner = guestUser()) {
  const spent: boolean[] = [];
  const users = {
    findOrCreateByVerifiedPhone: jest.fn().mockResolvedValue(owner),
    setUnverifiedGuestEmail: jest.fn().mockResolvedValue(true),
    findById: jest.fn().mockResolvedValue(owner),
  };
  const proofs = {
    withProof: jest.fn(
      async (
        _token: string,
        use: (phone: string) => Promise<{ spent: boolean; result: unknown }>,
      ) => {
        const outcome = await use(PHONE);
        spent.push(outcome.spent);
        return outcome.result;
      },
    ),
  };
  const guestAccess = {
    validateSession: jest.fn().mockResolvedValue({}),
    createSession: jest
      .fn()
      .mockResolvedValue({ guestSessionToken: 'gs_new', expiresAt: 'later' }),
    issueAccessToken: jest.fn().mockResolvedValue({
      guestAccessToken: 'ga_new',
      guestAccessExpiresInSeconds: 86400,
    }),
  };
  const service = new GuestIdentityService(
    users as unknown as UserRepository,
    proofs as unknown as PhoneProofService,
    guestAccess as unknown as GuestAccessService,
  );
  return { service, users, proofs, guestAccess, spent };
}

describe('GuestIdentityService.confirmVerification', () => {
  it('GUEST_VERIFIED with an access token bound to the guest session', async () => {
    const t = setup();

    await expect(
      t.service.confirmVerification({
        ...REQUEST,
        fullName: ' Ada  L ',
        guestSessionToken: 'gs_cart',
      }),
    ).resolves.toEqual({
      outcome: 'GUEST_VERIFIED',
      phone: PHONE,
      userId: GUEST_ID,
      guestAccessToken: 'ga_new',
      guestAccessExpiresInSeconds: 86400,
    });
    expect(t.users.findOrCreateByVerifiedPhone).toHaveBeenCalledWith(
      PHONE,
      'Ada L',
    );
    expect(t.guestAccess.issueAccessToken).toHaveBeenCalledWith(
      GUEST_ID,
      'gs_cart',
    );
    expect(t.spent).toEqual([true]);
  });

  it('names a new guest "Khách hàng" when no name is sent', async () => {
    const t = setup();

    await t.service.confirmVerification(REQUEST);

    expect(t.users.findOrCreateByVerifiedPhone).toHaveBeenCalledWith(
      PHONE,
      'Khách hàng',
    );
  });

  it('ACCOUNT_EXISTS: no user id, no access token, and a new guest session', async () => {
    const t = setup(accountUser({ phone: PHONE }));

    const result = await t.service.confirmVerification(REQUEST);

    expect(result).toEqual({
      outcome: 'ACCOUNT_EXISTS',
      phone: PHONE,
      userId: '',
      guestAccessToken: '',
      guestAccessExpiresInSeconds: 0,
      guestSessionToken: 'gs_new',
      guestSessionExpiresAt: 'later',
    });
    expect(t.guestAccess.createSession).toHaveBeenCalledWith(REQUEST.clientIp);
    expect(t.guestAccess.issueAccessToken).not.toHaveBeenCalled();
  });

  it('ACCOUNT_EXISTS keeps the guest session the caller already has', async () => {
    const t = setup(accountUser({ phone: PHONE }));

    const result = await t.service.confirmVerification({
      ...REQUEST,
      guestSessionToken: 'gs_cart',
    });

    expect(result).not.toHaveProperty('guestSessionToken');
    expect(t.guestAccess.createSession).not.toHaveBeenCalled();
  });

  it.each(['LOCKED', 'INACTIVE'])(
    '403 GUEST_PROFILE_LOCKED for a guest that is %s',
    async (status) => {
      const t = setup(guestUser({ status }));

      await expect(t.service.confirmVerification(REQUEST)).rejects.toEqual(
        new ForbiddenException('GUEST_PROFILE_LOCKED'),
      );
      expect(t.guestAccess.issueAccessToken).not.toHaveBeenCalled();
    },
  );

  it('checks the guest session before it spends the phone proof', async () => {
    const t = setup();
    t.guestAccess.validateSession.mockRejectedValue(
      new UnauthorizedException(),
    );

    await expect(
      t.service.confirmVerification({
        ...REQUEST,
        guestSessionToken: 'gs_bad',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(t.proofs.withProof).not.toHaveBeenCalled();
  });
});

describe('GuestIdentityService.setEmail', () => {
  it('stores the address in the form every email has', async () => {
    const t = setup();
    await expect(t.service.setEmail(GUEST_ID, ' Lan@Shop.Test ')).resolves.toBe(
      'lan@shop.test',
    );
    expect(t.users.setUnverifiedGuestEmail).toHaveBeenCalledWith(
      GUEST_ID,
      'lan@shop.test',
    );
  });

  it('keeps a verified address, and knows no account', async () => {
    const verified = setup(guestUser({ email: 'old@shop.test' }));
    verified.users.setUnverifiedGuestEmail.mockResolvedValue(false);
    await expect(
      verified.service.setEmail(GUEST_ID, 'new@shop.test'),
    ).resolves.toBe('old@shop.test');

    const account = setup(accountUser());
    account.users.setUnverifiedGuestEmail.mockResolvedValue(false);
    await expect(
      account.service.setEmail(GUEST_ID, 'new@shop.test'),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('refuses what is no address', async () => {
    const t = setup();
    await expect(t.service.setEmail(GUEST_ID, 'lan')).rejects.toMatchObject({
      status: 400,
    });
  });
});

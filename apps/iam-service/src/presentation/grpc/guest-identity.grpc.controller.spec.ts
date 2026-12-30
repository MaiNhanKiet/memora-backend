import type { GuestAccessService } from '../../application/users/guest-access.service';
import type { GuestEmailService } from '../../application/users/guest-email.service';
import { GuestIdentityGrpcController } from './guest-identity.grpc.controller';

describe('GuestIdentityGrpcController', () => {
  const guestUserId = '22222222-2222-4222-8222-222222222222';

  it('names the guest user id customerIdentityId for the other services', async () => {
    const controller = new GuestIdentityGrpcController(
      {
        validateAccessToken: () =>
          Promise.resolve({ guestUserId, expiresAt: 'later' }),
      } as unknown as GuestAccessService,
      {} as GuestEmailService,
    );

    await expect(
      controller.validateGuestAccessToken({ guestAccessToken: 'ga_token' }),
    ).resolves.toEqual({ customerIdentityId: guestUserId, expiresAt: 'later' });
  });

  it('treats an empty name as no name', async () => {
    const verifyAccessCode = jest.fn().mockResolvedValue({});
    const controller = new GuestIdentityGrpcController(
      {} as GuestAccessService,
      { verifyAccessCode } as unknown as GuestEmailService,
    );

    await controller.verifyGuestEmail({
      challengeId: 'challenge',
      code: '123456',
      fullName: ' ',
      guestSessionToken: 'gs_cart',
    });

    expect(verifyAccessCode).toHaveBeenCalledWith({
      challengeId: 'challenge',
      code: '123456',
      fullName: undefined,
      guestSessionToken: 'gs_cart',
    });
  });
});

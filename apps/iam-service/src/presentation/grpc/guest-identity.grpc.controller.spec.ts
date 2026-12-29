import type { GuestAccessService } from '../../application/users/guest-access.service';
import type { GuestEmailService } from '../../application/users/guest-email.service';
import type { GuestIdentityService } from '../../application/users/guest-identity.service';
import { GuestIdentityGrpcController } from './guest-identity.grpc.controller';

describe('GuestIdentityGrpcController', () => {
  const guestUserId = '22222222-2222-4222-8222-222222222222';

  it('names the guest user id customerIdentityId for the other services', async () => {
    const controller = new GuestIdentityGrpcController(
      {} as GuestIdentityService,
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

  it('treats an empty name as no name, and requires the phone credential', async () => {
    const confirmVerification = jest.fn().mockResolvedValue({});
    const controller = new GuestIdentityGrpcController(
      { confirmVerification } as unknown as GuestIdentityService,
      {} as GuestAccessService,
      {} as GuestEmailService,
    );

    await controller.confirmGuestIdentityVerification({
      firebaseIdToken: 'token',
      fullName: ' ',
      clientIp: '203.0.113.9',
    });

    expect(confirmVerification).toHaveBeenCalledWith({
      firebaseIdToken: 'token',
      fullName: undefined,
      guestSessionToken: undefined,
      clientIp: '203.0.113.9',
    });
    expect(() =>
      controller.confirmGuestIdentityVerification({
        firebaseIdToken: '',
        clientIp: '',
      }),
    ).toThrow('Phone credential is required');
  });
});

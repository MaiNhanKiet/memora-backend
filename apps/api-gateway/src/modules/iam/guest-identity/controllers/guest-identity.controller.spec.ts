import type { IamGrpcClient } from '../../clients/iam-grpc.client';
import { GuestIdentityController } from './guest-identity.controller';

describe('GuestIdentityController', () => {
  const iam = {
    sendGuestEmailCode: jest.fn().mockResolvedValue({
      challengeId: 'challenge',
      expiresInSeconds: 300,
      retryAfterSeconds: 60,
    }),
    verifyGuestEmail: jest.fn(),
  };
  const controller = new GuestIdentityController(
    iam as unknown as IamGrpcClient,
  );

  it('sends a code to an email', async () => {
    await expect(
      controller.sendEmailCode({ email: 'lan@example.com' }),
    ).resolves.toEqual({
      challengeId: 'challenge',
      expiresInSeconds: 300,
      retryAfterSeconds: 60,
    });
    expect(iam.sendGuestEmailCode).toHaveBeenCalledWith('lan@example.com');
  });

  it('forwards the code, the name and the guest session header', async () => {
    const verified = {
      outcome: 'GUEST_VERIFIED',
      email: 'lan@example.com',
      userId: 'guest',
      guestAccessToken: 'ga_token',
      guestAccessExpiresInSeconds: 86400,
    };
    iam.verifyGuestEmail.mockResolvedValue(verified);
    const code = { challengeId: 'challenge', code: '123456' };

    await expect(
      controller.verifyEmail({ ...code, fullName: 'Lan' }, 'gs_cart'),
    ).resolves.toEqual(verified);
    expect(iam.verifyGuestEmail).toHaveBeenLastCalledWith({
      ...code,
      fullName: 'Lan',
      guestSessionToken: 'gs_cart',
    });

    await controller.verifyEmail(code);
    expect(iam.verifyGuestEmail).toHaveBeenLastCalledWith(code);
  });
});

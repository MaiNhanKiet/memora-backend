import type { Request } from 'express';
import type { IamGrpcClient } from '../../clients/iam-grpc.client';
import { GuestIdentityController } from './guest-identity.controller';

describe('GuestIdentityController', () => {
  const request = { ip: '203.0.113.9', headers: {} } as unknown as Request;
  const iam = {
    confirmGuestIdentityVerification: jest.fn().mockResolvedValue({
      outcome: 'ACCOUNT_EXISTS',
      phone: '+84912345678',
      userId: '',
      guestAccessToken: '',
      guestAccessExpiresInSeconds: 0,
    }),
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

  it('forwards the Firebase token, the name and the guest session header', async () => {
    await expect(
      controller.confirmVerification(
        { firebaseIdToken: 'token', fullName: 'Ada' },
        request,
        'gs_cart',
      ),
    ).resolves.toEqual({ outcome: 'ACCOUNT_EXISTS', phone: '+84912345678' });
    expect(iam.confirmGuestIdentityVerification).toHaveBeenCalledWith({
      firebaseIdToken: 'token',
      fullName: 'Ada',
      guestSessionToken: 'gs_cart',
      clientIp: expect.any(String) as string,
    });
  });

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

  it('gives an access to a guest only', async () => {
    const body = { challengeId: 'challenge', code: '123456' };
    iam.verifyGuestEmail.mockResolvedValue({
      outcome: 'GUEST_VERIFIED',
      guestAccessToken: 'ga_token',
      guestAccessExpiresInSeconds: 86400,
    });
    await expect(controller.verifyEmail(body)).resolves.toEqual({
      outcome: 'GUEST_VERIFIED',
      guestAccessToken: 'ga_token',
      guestAccessExpiresInSeconds: 86400,
    });
    expect(iam.verifyGuestEmail).toHaveBeenCalledWith(body);

    for (const outcome of ['ACCOUNT_EXISTS', 'NO_CLAIMS']) {
      iam.verifyGuestEmail.mockResolvedValue({ outcome });
      await expect(controller.verifyEmail(body)).resolves.toEqual({
        outcome,
        guestAccessToken: null,
        guestAccessExpiresInSeconds: null,
      });
    }
  });

  it('sends no session when the header is missing', async () => {
    await controller.confirmVerification({ firebaseIdToken: 'token' }, request);

    expect(iam.confirmGuestIdentityVerification).toHaveBeenLastCalledWith({
      firebaseIdToken: 'token',
      clientIp: expect.any(String) as string,
    });
  });
});

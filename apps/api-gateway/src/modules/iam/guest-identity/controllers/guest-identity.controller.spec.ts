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

  it('sends no session when the header is missing', async () => {
    await controller.confirmVerification({ firebaseIdToken: 'token' }, request);

    expect(iam.confirmGuestIdentityVerification).toHaveBeenLastCalledWith({
      firebaseIdToken: 'token',
      clientIp: expect.any(String) as string,
    });
  });
});

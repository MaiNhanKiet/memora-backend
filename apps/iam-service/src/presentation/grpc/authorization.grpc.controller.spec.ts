import type { AuthenticationService } from '../../application/auth/authentication.service';
import type { AuthorizationService } from '../../application/authorization/authorization.service';
import type { CustomerIdentitiesService } from '../../application/users/customer-identities.service';
import type { GuestOrderSyncService } from '../../application/users/guest-order-sync.service';
import { AuthorizationGrpcController } from './authorization.grpc.controller';

// Plan iam-guest-order-sync: the principal of every request carries the pending flag and the
// primary identity read at that request, so a sync shows on the next request.
describe('AuthorizationGrpcController.validateAccessToken', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const primaryId = '22222222-2222-4222-8222-222222222222';
  const principal = {
    user: { id: userId },
    emailVerified: true,
    authorization: { roleCodes: ['CUSTOMER'] },
    claims: { jti: 'jti-1' },
  };

  let identities: { findPrimaryByUserId: jest.Mock };
  let guestOrderSync: { findSyncableGuest: jest.Mock };
  let controller: AuthorizationGrpcController;

  beforeEach(() => {
    identities = { findPrimaryByUserId: jest.fn() };
    guestOrderSync = { findSyncableGuest: jest.fn() };
    controller = new AuthorizationGrpcController(
      {
        verifyAccessToken: jest.fn().mockResolvedValue(principal),
      } as unknown as AuthenticationService,
      {} as AuthorizationService,
      identities as unknown as CustomerIdentitiesService,
      guestOrderSync as unknown as GuestOrderSyncService,
    );
  });

  it('flags a pending account (no primary, syncable guest) without a customer identity', async () => {
    identities.findPrimaryByUserId.mockResolvedValue(null);
    guestOrderSync.findSyncableGuest.mockResolvedValue({ id: primaryId });

    await expect(
      controller.validateAccessToken({ accessCredential: 'token' }),
    ).resolves.toEqual({
      userId,
      tokenId: 'jti-1',
      emailVerified: true,
      guestOrderSyncPending: true,
    });
  });

  it('returns the primary (for example right after a sync) and skips the pending check', async () => {
    identities.findPrimaryByUserId.mockResolvedValue({ id: primaryId });

    await expect(
      controller.validateAccessToken({ accessCredential: 'token' }),
    ).resolves.toEqual({
      userId,
      tokenId: 'jti-1',
      emailVerified: true,
      customerIdentityId: primaryId,
    });
    expect(guestOrderSync.findSyncableGuest).not.toHaveBeenCalled();
  });

  it('no primary and nothing to sync (staff, admin-created): no flag', async () => {
    identities.findPrimaryByUserId.mockResolvedValue(null);
    guestOrderSync.findSyncableGuest.mockResolvedValue(null);

    const result = await controller.validateAccessToken({
      accessCredential: 'token',
    });
    expect(result).not.toHaveProperty('guestOrderSyncPending');
    expect(result).not.toHaveProperty('customerIdentityId');
  });
});

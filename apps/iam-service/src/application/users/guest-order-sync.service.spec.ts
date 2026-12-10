import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { GUEST_ORDER_SYNC_ERROR } from '@app/contracts';
import type { CustomerIdentity } from '../../../generated/prisma/client';
import type { RedisGuestOrderSyncStore } from '../../persistence/redis/guest-order-sync.store';
import type { CustomerIdentityRepository } from '../../repositories/customer-identity.repository';
import type { AuthenticationService } from '../auth/authentication.service';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import type { SecurityAuditService } from '../auth/security-audit.service';
import type { GuestAccessService } from './guest-access.service';
import {
  GuestOrderSyncService,
  type GuestOrderSyncPrincipal,
} from './guest-order-sync.service';

// Plan iam-guest-order-sync decisions 5.1-5.4.
describe('GuestOrderSyncService', () => {
  const userA = '11111111-1111-4111-8111-111111111111';
  const userB = '44444444-4444-4444-8444-444444444444';
  const guestA = '22222222-2222-4222-8222-222222222222';
  const otherPrimary = '33333333-3333-4333-8333-333333333333';
  const adminId = '99999999-9999-4999-8999-999999999999';
  const requestId = '55555555-5555-4555-8555-555555555555';
  const tokens: Record<string, string> = {
    'token-a': userA,
    'token-b': userB,
  };

  let identities: {
    findPrimaryByUserId: jest.Mock;
    findEarliestLinkableGuestByEmail: jest.Mock;
    linkPendingGuestAsPrimary: jest.Mock;
  };
  let authentication: { verifyAccessToken: jest.Mock };
  let guestAccess: { revokeAccessForIdentity: jest.Mock };
  let audit: { record: jest.Mock };
  let replays: { remember: jest.Mock; recall: jest.Mock };
  let service: GuestOrderSyncService;

  function principal(
    userId: string,
    overrides: Partial<GuestOrderSyncPrincipal['user']> = {},
    roleCodes: string[] = ['CUSTOMER'],
  ): GuestOrderSyncPrincipal {
    return {
      user: {
        id: userId,
        email: userId === userA ? 'a@example.com' : 'b@example.com',
        createdByUserId: null,
        emailVerifiedAt: new Date('2026-12-01T00:00:00.000Z'),
        ...overrides,
      } as GuestOrderSyncPrincipal['user'],
      authorization: { roleCodes },
    };
  }

  function linkedIdentity(id: string, userId: string): CustomerIdentity {
    return {
      id,
      userId,
      isPrimaryForUser: true,
      accountLinkedAt: new Date('2026-12-10T01:00:00.000Z'),
    } as CustomerIdentity;
  }

  beforeEach(() => {
    identities = {
      findPrimaryByUserId: jest.fn().mockResolvedValue(null),
      findEarliestLinkableGuestByEmail: jest.fn(),
      linkPendingGuestAsPrimary: jest.fn(),
    };
    authentication = {
      verifyAccessToken: jest.fn((token: string) => {
        const userId = tokens[token];
        if (userId === undefined) {
          return Promise.reject(new UnauthorizedException('Unauthenticated'));
        }
        return Promise.resolve(principal(userId));
      }),
    };
    guestAccess = { revokeAccessForIdentity: jest.fn().mockResolvedValue(1) };
    audit = { record: jest.fn() };
    replays = {
      remember: jest.fn().mockResolvedValue(undefined),
      recall: jest.fn().mockResolvedValue(null),
    };
    service = new GuestOrderSyncService(
      authentication as unknown as AuthenticationService,
      identities as unknown as CustomerIdentityRepository,
      guestAccess as unknown as GuestAccessService,
      audit as unknown as SecurityAuditService,
      replays as unknown as RedisGuestOrderSyncStore,
    );
  });

  describe('findSyncableGuest (pending detection)', () => {
    it('self-registered verified customer with a guest identity is pending', async () => {
      identities.findEarliestLinkableGuestByEmail.mockResolvedValue({
        id: guestA,
      });

      await expect(
        service.findSyncableGuest(principal(userA)),
      ).resolves.toEqual({ id: guestA });
      expect(identities.findEarliestLinkableGuestByEmail).toHaveBeenCalledWith(
        'a@example.com',
      );
    });

    it('admin-created account (D3), staff and unverified accounts are never pending, without a DB read', async () => {
      await expect(
        service.findSyncableGuest(
          principal(userA, { createdByUserId: adminId }),
        ),
      ).resolves.toBeNull();
      await expect(
        service.findSyncableGuest(principal(userA, {}, ['STORE_STAFF'])),
      ).resolves.toBeNull();
      await expect(
        service.findSyncableGuest(principal(userA, { emailVerifiedAt: null })),
      ).resolves.toBeNull();
      expect(
        identities.findEarliestLinkableGuestByEmail,
      ).not.toHaveBeenCalled();
    });
  });

  describe('getMyState', () => {
    it('PENDING with the guest identity of the token owner only', async () => {
      identities.findEarliestLinkableGuestByEmail.mockResolvedValue({
        id: guestA,
      });

      await expect(service.getMyState('token-a')).resolves.toEqual({
        status: 'PENDING',
        guestCustomerIdentityId: guestA,
      });
    });

    it('NONE once the account has a primary identity', async () => {
      identities.findPrimaryByUserId.mockResolvedValue({ id: otherPrimary });

      await expect(service.getMyState('token-a')).resolves.toEqual({
        status: 'NONE',
      });
      expect(
        identities.findEarliestLinkableGuestByEmail,
      ).not.toHaveBeenCalled();
    });

    it('rejects an invalid access token', async () => {
      await expect(service.getMyState('forged')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('syncMyGuestOrders', () => {
    beforeEach(() => {
      identities.findEarliestLinkableGuestByEmail.mockResolvedValue({
        id: guestA,
      });
    });

    it('links the guest identity, audits with source guest_order_sync and revokes guest tokens', async () => {
      identities.linkPendingGuestAsPrimary.mockResolvedValue({
        kind: 'linked',
        identity: linkedIdentity(guestA, userA),
      });

      const result = await service.syncMyGuestOrders('token-a', requestId);

      expect(result).toEqual({
        customerIdentityId: guestA,
        userId: userA,
        isPrimaryForUser: true,
        accountLinkedAt: '2026-12-10T01:00:00.000Z',
      });
      expect(identities.linkPendingGuestAsPrimary).toHaveBeenCalledWith({
        userId: userA,
        email: 'a@example.com',
      });
      expect(audit.record).toHaveBeenCalledWith({
        userId: userA,
        action: SECURITY_AUDIT_ACTION.GUEST_IDENTITY_LINKED,
        metadata: { customerIdentityId: guestA, source: 'guest_order_sync' },
      });
      expect(guestAccess.revokeAccessForIdentity).toHaveBeenCalledWith(guestA);
      expect(replays.remember).toHaveBeenCalledWith(userA, requestId, guestA);
    });

    it('still succeeds when guest token revocation fails', async () => {
      identities.linkPendingGuestAsPrimary.mockResolvedValue({
        kind: 'linked',
        identity: linkedIdentity(guestA, userA),
      });
      guestAccess.revokeAccessForIdentity.mockRejectedValue(new Error('redis'));

      await expect(
        service.syncMyGuestOrders('token-a', requestId),
      ).resolves.toMatchObject({ customerIdentityId: guestA });
    });

    it('is idempotent: replaying the same requestId after success returns 200 with the identity', async () => {
      identities.findPrimaryByUserId.mockResolvedValue(
        linkedIdentity(guestA, userA),
      );
      replays.recall.mockResolvedValue(guestA);

      await expect(
        service.syncMyGuestOrders('token-a', requestId),
      ).resolves.toMatchObject({ customerIdentityId: guestA, userId: userA });
      expect(identities.linkPendingGuestAsPrimary).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('a concurrent request that lost the race to the same link returns the identity', async () => {
      identities.linkPendingGuestAsPrimary.mockResolvedValue({
        kind: 'existing',
        identity: linkedIdentity(guestA, userA),
      });

      await expect(
        service.syncMyGuestOrders('token-a', requestId),
      ).resolves.toMatchObject({ customerIdentityId: guestA });
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('409 GUEST_ORDER_SYNC_NOT_PENDING when the account is not pending', async () => {
      identities.findPrimaryByUserId.mockResolvedValue(
        linkedIdentity(otherPrimary, userA),
      );

      await expect(
        service.syncMyGuestOrders('token-a', requestId),
      ).rejects.toEqual(
        new ConflictException(GUEST_ORDER_SYNC_ERROR.NOT_PENDING),
      );
      expect(identities.linkPendingGuestAsPrimary).not.toHaveBeenCalled();
    });

    it('409 when a different requestId is replayed after another sync', async () => {
      identities.findPrimaryByUserId.mockResolvedValue(
        linkedIdentity(guestA, userA),
      );
      replays.recall.mockResolvedValue(null);

      await expect(
        service.syncMyGuestOrders('token-a', requestId),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('409 when the guest identity disappeared or another primary won', async () => {
      identities.linkPendingGuestAsPrimary.mockResolvedValueOnce({
        kind: 'none',
      });
      await expect(
        service.syncMyGuestOrders('token-a', requestId),
      ).rejects.toBeInstanceOf(ConflictException);

      identities.linkPendingGuestAsPrimary.mockResolvedValueOnce({
        kind: 'existing',
        identity: linkedIdentity(otherPrimary, userA),
      });
      await expect(
        service.syncMyGuestOrders('token-a', requestId),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(audit.record).not.toHaveBeenCalled();
    });

    it("cross-user isolation: user B's token only ever resolves user B's email and id", async () => {
      identities.findEarliestLinkableGuestByEmail.mockImplementation(
        (email: string) =>
          Promise.resolve(email === 'a@example.com' ? { id: guestA } : null),
      );

      await expect(service.getMyState('token-b')).resolves.toEqual({
        status: 'NONE',
      });
      await expect(
        service.syncMyGuestOrders('token-b', requestId),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(
        identities.findEarliestLinkableGuestByEmail,
      ).not.toHaveBeenCalledWith('a@example.com');
      expect(identities.linkPendingGuestAsPrimary).not.toHaveBeenCalled();
      // A replay key is scoped to the caller: user B cannot reuse user A's requestId.
      expect(replays.recall).toHaveBeenCalledWith(userB, requestId);
    });
  });
});

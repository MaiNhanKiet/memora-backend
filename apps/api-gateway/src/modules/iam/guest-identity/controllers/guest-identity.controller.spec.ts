import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { GUEST_ORDER_SYNC_ERROR } from '@app/contracts';
import type { OrderingGrpcClient } from '../../../ordering/clients/ordering-grpc.client';
import type { GatewayAuthenticatedPrincipal } from '../../auth/gateway-principal';
import type { IamGrpcClient } from '../../clients/iam-grpc.client';
import { GuestIdentityController } from './guest-identity.controller';

// Plan iam-guest-order-sync: Gateway composes IAM (which guest identity) and Commerce (its orders).
describe('GuestIdentityController guest order sync', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const guestId = '22222222-2222-4222-8222-222222222222';
  const requestId = '55555555-5555-4555-8555-555555555555';

  const pending: GatewayAuthenticatedPrincipal = {
    userId,
    accessCredential: 'token-a',
    emailVerified: true,
    tokenId: 'jti',
    guestOrderSyncPending: true,
  };
  const notPending: GatewayAuthenticatedPrincipal = {
    userId,
    accessCredential: 'token-a',
    emailVerified: true,
    tokenId: 'jti',
    customerIdentityId: guestId,
  };

  let iam: {
    getMyCustomerIdentity: jest.Mock;
    getMyGuestOrderSync: jest.Mock;
    syncMyGuestOrders: jest.Mock;
  };
  let ordering: { listGuestIdentityOrders: jest.Mock };
  let controller: GuestIdentityController;

  beforeEach(() => {
    iam = {
      getMyCustomerIdentity: jest.fn().mockResolvedValue({}),
      getMyGuestOrderSync: jest.fn().mockResolvedValue({
        status: 'PENDING',
        guestCustomerIdentityId: guestId,
      }),
      syncMyGuestOrders: jest.fn(),
    };
    ordering = {
      listGuestIdentityOrders: jest.fn().mockResolvedValue({
        items: [
          {
            id: '44444444-4444-4444-8444-444444444444',
            orderNo: 'MEM-0001',
            status: 'COMPLETED',
            sourcePlanMode: 'ALL_NONE',
            itemsCount: 2,
            totalAmount: 9_000_000,
            currency: 'VND',
            recipientName: 'Guest Buyer',
            createdAt: '2026-11-01T00:00:00.000Z',
            updatedAt: '2026-11-02T00:00:00.000Z',
          },
        ],
        total: 3,
        page: 1,
        limit: 1,
      }),
    };
    controller = new GuestIdentityController(
      iam as unknown as IamGrpcClient,
      ordering as unknown as OrderingGrpcClient,
    );
  });

  describe('GET /identities/me', () => {
    it('NONE without calling IAM sync state or Commerce when the principal is not pending', async () => {
      const result = await controller.getMyIdentity(notPending);

      expect(result.guestOrderSync).toEqual({ status: 'NONE' });
      expect(iam.getMyGuestOrderSync).not.toHaveBeenCalled();
      expect(ordering.listGuestIdentityOrders).not.toHaveBeenCalled();
    });

    it('PENDING with the order count of the IAM-matched guest identity', async () => {
      const result = await controller.getMyIdentity(pending);

      expect(result).toEqual({
        primary: null,
        guestOrderSync: { status: 'PENDING', orderCount: 3 },
      });
      expect(ordering.listGuestIdentityOrders).toHaveBeenCalledWith({
        actor: { userId },
        guestCustomerIdentityId: guestId,
        page: 1,
        limit: 1,
      });
    });

    it('PENDING without orderCount when Commerce is unavailable', async () => {
      ordering.listGuestIdentityOrders.mockRejectedValue(
        new ServiceUnavailableException(),
      );

      await expect(controller.getMyIdentity(pending)).resolves.toMatchObject({
        guestOrderSync: { status: 'PENDING' },
      });
    });
  });

  describe('GET /identities/me/guest-orders', () => {
    it('lists the orders of the guest identity IAM resolved from the caller token', async () => {
      const response = await controller.listMyGuestOrders(pending, {
        page: 1,
        limit: 10,
      });

      expect(iam.getMyGuestOrderSync).toHaveBeenCalledWith('token-a');
      expect(ordering.listGuestIdentityOrders).toHaveBeenCalledWith({
        actor: { userId },
        guestCustomerIdentityId: guestId,
        page: 1,
        limit: 10,
      });
      expect(response.data).toEqual([
        {
          id: '44444444-4444-4444-8444-444444444444',
          orderNo: 'MEM-0001',
          status: 'COMPLETED',
          totalAmount: 9_000_000,
          currency: 'VND',
          ringCount: 2,
          createdAt: '2026-11-01T00:00:00.000Z',
        },
      ]);
      // Recipient PII stays out of the list.
      expect(response.data[0]).not.toHaveProperty('recipientName');
    });

    it('409 GUEST_ORDER_SYNC_NOT_PENDING when IAM reports NONE (other user, or already synced)', async () => {
      iam.getMyGuestOrderSync.mockResolvedValue({ status: 'NONE' });

      await expect(
        controller.listMyGuestOrders(notPending, { page: 1, limit: 10 }),
      ).rejects.toEqual(
        new ConflictException(GUEST_ORDER_SYNC_ERROR.NOT_PENDING),
      );
      expect(ordering.listGuestIdentityOrders).not.toHaveBeenCalled();
    });
  });

  describe('POST /identities/me/guest-orders/sync', () => {
    it('forwards only the caller access token and requestId to IAM', async () => {
      const linked = {
        customerIdentityId: guestId,
        userId,
        isPrimaryForUser: true,
        accountLinkedAt: '2026-12-10T01:00:00.000Z',
      };
      iam.syncMyGuestOrders.mockResolvedValue(linked);

      await expect(
        controller.syncMyGuestOrders(pending, { requestId }),
      ).resolves.toEqual(linked);
      expect(iam.syncMyGuestOrders).toHaveBeenCalledWith('token-a', requestId);
    });
  });
});

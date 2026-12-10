import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { IamGrpcClient } from '../../clients/iam-grpc.client';
import type { GatewayAuthenticatedPrincipal } from '../gateway-principal';
import { JwtAuthGuard } from './jwt-auth.guard';

// Plan iam-guest-order-sync: the principal exposes IAM's pending flag; nothing comes from the client.
describe('JwtAuthGuard guest order sync flag', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const identityId = '22222222-2222-4222-8222-222222222222';

  let validateAccessToken: jest.Mock;
  let guard: JwtAuthGuard;

  beforeEach(() => {
    validateAccessToken = jest.fn();
    guard = new JwtAuthGuard(new Reflector(), {
      validateAccessToken,
    } as unknown as IamGrpcClient);
  });

  async function authenticate(
    headers: Record<string, string>,
  ): Promise<GatewayAuthenticatedPrincipal | undefined> {
    const request: {
      headers: Record<string, string>;
      user?: GatewayAuthenticatedPrincipal;
    } = { headers };
    const context = {
      getType: () => 'http',
      getHandler: () => authenticate,
      getClass: () => JwtAuthGuardSpecRoute,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    await guard.canActivate(context);
    return request.user;
  }

  it('sets guestOrderSyncPending when IAM reports it', async () => {
    validateAccessToken.mockResolvedValue({
      userId,
      tokenId: 'jti',
      emailVerified: true,
      guestOrderSyncPending: true,
    });

    const user = await authenticate({ authorization: 'Bearer token' });

    expect(user).toMatchObject({ userId, guestOrderSyncPending: true });
    expect(user).not.toHaveProperty('customerIdentityId');
  });

  it('carries the customer identity IAM read at this request (after a sync) without the flag', async () => {
    validateAccessToken.mockResolvedValue({
      userId,
      tokenId: 'jti',
      emailVerified: true,
      customerIdentityId: identityId,
    });

    const user = await authenticate({ authorization: 'Bearer token' });

    expect(user).toMatchObject({ customerIdentityId: identityId });
    expect(user).not.toHaveProperty('guestOrderSyncPending');
  });

  it('ignores a client header that claims the flag', async () => {
    validateAccessToken.mockResolvedValue({
      userId,
      tokenId: 'jti',
      emailVerified: true,
    });

    const user = await authenticate({
      authorization: 'Bearer token',
      'x-guest-order-sync-pending': 'true',
    });

    expect(user).not.toHaveProperty('guestOrderSyncPending');
  });
});

class JwtAuthGuardSpecRoute {}

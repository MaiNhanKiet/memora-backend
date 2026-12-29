import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AUTH_METADATA } from '@app/common';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import type { IamGrpcClient } from '../../clients/iam-grpc.client';
import type { GatewayAuthenticatedPrincipal } from '../gateway-principal';
import { JwtAuthGuard } from './jwt-auth.guard';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const GUEST_ID = '22222222-2222-4222-8222-222222222222';

class CustomerRoute {
  handle(this: void): void {}
}
class GuestRoute {
  handle(this: void): void {}
}
Reflect.defineMetadata(
  AUTH_METADATA.ALLOW_GUEST,
  { verified: true },
  GuestRoute.prototype.handle,
);

class ClaimRoute {
  handle(this: void): void {}
}
Reflect.defineMetadata(
  AUTH_METADATA.ALLOW_GUEST,
  { verified: true, claims: true },
  ClaimRoute.prototype.handle,
);

describe('JwtAuthGuard', () => {
  const iam = {
    validateAccessToken: jest.fn(),
    validateGuestAccessToken: jest.fn(),
  };
  const guard = new JwtAuthGuard(
    new Reflector(),
    iam as unknown as IamGrpcClient,
  );

  async function run(
    route: typeof CustomerRoute | typeof GuestRoute | typeof ClaimRoute,
    headers: Record<string, string>,
  ) {
    const request: {
      headers: Record<string, string>;
      user?: GatewayAuthenticatedPrincipal;
      guest?: GatewayGuest;
    } = { headers };
    await guard.canActivate({
      getType: () => 'http',
      getHandler: () => route.prototype.handle,
      getClass: () => route,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext);
    return request;
  }

  beforeEach(() => jest.resetAllMocks());

  it('puts the customer id IAM returned on the principal', async () => {
    iam.validateAccessToken.mockResolvedValue({
      userId: USER_ID,
      tokenId: 'jti',
      emailVerified: true,
      customerIdentityId: USER_ID,
    });

    const { user } = await run(CustomerRoute, {
      authorization: 'Bearer token',
    });

    expect(user).toEqual({
      userId: USER_ID,
      accessCredential: 'token',
      emailVerified: true,
      tokenId: 'jti',
      customerIdentityId: USER_ID,
    });
  });

  it('leaves the customer id out for staff', async () => {
    iam.validateAccessToken.mockResolvedValue({
      userId: USER_ID,
      tokenId: 'jti',
      emailVerified: true,
    });

    const { user } = await run(CustomerRoute, {
      authorization: 'Bearer token',
    });

    expect(user).not.toHaveProperty('customerIdentityId');
  });

  it('accepts a verified guest only where the route allows guests', async () => {
    iam.validateGuestAccessToken.mockResolvedValue({
      customerIdentityId: GUEST_ID,
      expiresAt: 'later',
    });

    const { guest } = await run(GuestRoute, { 'x-guest-access': 'ga_token' });
    expect(guest).toEqual({
      kind: 'VERIFIED_GUEST',
      customerIdentityId: GUEST_ID,
    });
    await expect(
      run(CustomerRoute, { 'x-guest-access': 'ga_token' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('takes a proven email for claims only, a proven phone for both', async () => {
    const as = (scope: string) =>
      iam.validateGuestAccessToken.mockResolvedValue({
        customerIdentityId: GUEST_ID,
        expiresAt: 'later',
        scope,
      });
    const headers = { 'x-guest-access': 'ga_token' };

    as('guest-claim');
    await expect(run(GuestRoute, headers)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect((await run(ClaimRoute, headers)).guest).toEqual({
      kind: 'VERIFIED_GUEST',
      customerIdentityId: GUEST_ID,
    });

    as('guest-order');
    expect((await run(GuestRoute, headers)).guest).toBeDefined();
    expect((await run(ClaimRoute, headers)).guest).toBeDefined();
  });

  it('401 when IAM no longer accepts the guest token', async () => {
    iam.validateGuestAccessToken.mockRejectedValue(
      new UnauthorizedException('Invalid guest credential'),
    );

    await expect(
      run(GuestRoute, { 'x-guest-access': 'ga_token' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  CUSTOMER_IDENTITY_REQUIRED_MESSAGE,
  mapGrpcErrorToHttpException,
} from '@app/common';
import {
  CUSTOMER_IDENTITY_REQUIRED,
  GUEST_ORDER_SYNC_ERROR,
} from '@app/contracts';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { firstValueFrom, of, throwError, type Observable } from 'rxjs';
import { RequiresGuestOrderSync } from '../../../../common/decorators/requires-guest-order-sync.decorator';
import type { GatewayAuthenticatedPrincipal } from '../../auth/gateway-principal';
import { GuestOrderSyncInterceptor } from './guest-order-sync.interceptor';

class RoutesFixture {
  @RequiresGuestOrderSync()
  addCartItem(): void {}

  listOrders(): void {}
}

// Plan iam-guest-order-sync 5.2: one central 409 for pending accounts only.
describe('GuestOrderSyncInterceptor', () => {
  const pending: GatewayAuthenticatedPrincipal = {
    userId: '11111111-1111-4111-8111-111111111111',
    accessCredential: 'token',
    emailVerified: true,
    tokenId: 'jti',
    guestOrderSyncPending: true,
  };
  const synced: GatewayAuthenticatedPrincipal = {
    userId: '11111111-1111-4111-8111-111111111111',
    accessCredential: 'token',
    emailVerified: true,
    tokenId: 'jti',
    customerIdentityId: '22222222-2222-4222-8222-222222222222',
  };
  const staff: GatewayAuthenticatedPrincipal = {
    userId: '33333333-3333-4333-8333-333333333333',
    accessCredential: 'token',
    emailVerified: true,
    tokenId: 'jti',
  };

  const interceptor = new GuestOrderSyncInterceptor(new Reflector());

  function context(
    handler: keyof RoutesFixture,
    user: GatewayAuthenticatedPrincipal | undefined,
  ): ExecutionContext {
    return {
      getType: () => 'http',
      getHandler: (): unknown =>
        Object.getOwnPropertyDescriptor(RoutesFixture.prototype, handler)
          ?.value,
      getClass: () => RoutesFixture,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
  }

  function handler(result: () => Observable<unknown>): CallHandler {
    return { handle: jest.fn(result) };
  }

  const identityRequired = () =>
    throwError(() =>
      mapGrpcErrorToHttpException({
        code: GrpcStatus.INVALID_ARGUMENT,
        details: CUSTOMER_IDENTITY_REQUIRED_MESSAGE,
      }),
    );

  it('blocks a marked purchase route for a pending account before the handler runs', () => {
    const handle = jest.fn(() => of('created'));

    expect(() =>
      interceptor.intercept(context('addCartItem', pending), { handle }),
    ).toThrow(new ConflictException(GUEST_ORDER_SYNC_ERROR.REQUIRED));
    expect(handle).not.toHaveBeenCalled();
  });

  it('translates the "no customer identity" error of any route into 409 for a pending account', async () => {
    const next = handler(identityRequired);

    const error: unknown = await firstValueFrom(
      interceptor.intercept(context('listOrders', pending), next),
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as HttpException).getResponse()).toMatchObject({
      statusCode: 409,
      message: GUEST_ORDER_SYNC_ERROR.REQUIRED,
    });
  });

  it('keeps other errors of a pending account unchanged', async () => {
    const forbidden = new ForbiddenException('Permission denied');
    const next = handler(() => throwError(() => forbidden));

    await expect(
      firstValueFrom(
        interceptor.intercept(context('listOrders', pending), next),
      ),
    ).rejects.toBe(forbidden);
  });

  it('lets a synced customer through marked routes', async () => {
    const next = handler(() => of('created'));

    await expect(
      firstValueFrom(
        interceptor.intercept(context('addCartItem', synced), next),
      ),
    ).resolves.toBe('created');
  });

  it('turns the "no customer identity" error of a signed-in account without the flag into 409 CUSTOMER_IDENTITY_REQUIRED', async () => {
    const next = handler(identityRequired);

    const error: unknown = await firstValueFrom(
      interceptor.intercept(context('listOrders', staff), next),
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as HttpException).getResponse()).toMatchObject({
      statusCode: 409,
      message: CUSTOMER_IDENTITY_REQUIRED,
    });
  });

  it('keeps other errors of an account without the flag unchanged', async () => {
    const forbidden = new ForbiddenException('Permission denied');
    const next = handler(() => throwError(() => forbidden));

    await expect(
      firstValueFrom(interceptor.intercept(context('listOrders', staff), next)),
    ).rejects.toBe(forbidden);
  });

  it('leaves guest flows (no signed-in user) untouched', async () => {
    const next = handler(() => of('guest cart'));
    await expect(
      firstValueFrom(
        interceptor.intercept(context('addCartItem', undefined), next),
      ),
    ).resolves.toBe('guest cart');

    const failing = handler(() =>
      throwError(
        () => new BadRequestException(CUSTOMER_IDENTITY_REQUIRED_MESSAGE),
      ),
    );
    await expect(
      firstValueFrom(
        interceptor.intercept(context('listOrders', undefined), failing),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

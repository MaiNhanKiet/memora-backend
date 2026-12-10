import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CUSTOMER_IDENTITY_REQUIRED_MESSAGE, isRecord } from '@app/common';
import {
  CUSTOMER_IDENTITY_REQUIRED,
  GUEST_ORDER_SYNC_ERROR,
} from '@app/contracts';
import { catchError, throwError, type Observable } from 'rxjs';
import { REQUIRES_GUEST_ORDER_SYNC } from '../../../../common/decorators/requires-guest-order-sync.decorator';
import type { GatewayAuthenticatedPrincipal } from '../../auth/gateway-principal';

interface RequestWithPrincipal {
  user?: GatewayAuthenticatedPrincipal;
}

/**
 * Plan iam-guest-order-sync 5.2, in one place for every route. Only a signed-in
 * principal that IAM flagged `guestOrderSyncPending` (ValidateAccessToken, read on
 * every request) is affected; guests, staff and synced customers pass through.
 * - A route marked `@RequiresGuestOrderSync()` answers 409 GUEST_ORDER_SYNC_REQUIRED
 *   before its handler runs (purchase entry points that do not need the identity).
 * - Any route whose owning service rejects the call for lack of a customer identity
 *   (the 400 of `requireCustomerActor`) answers 409 GUEST_ORDER_SYNC_REQUIRED instead.
 * - Any other signed-in caller without a customer identity gets 409
 *   CUSTOMER_IDENTITY_REQUIRED instead of the bare 400: sign in again (IAM provisions the
 *   primary identity when it issues a session).
 * Runs after the guards, so 401/403 keep their precedence.
 */
@Injectable()
export class GuestOrderSyncInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }
    const request = context.switchToHttp().getRequest<RequestWithPrincipal>();
    if (request.user?.guestOrderSyncPending !== true) {
      return next
        .handle()
        .pipe(
          catchError((error: unknown) =>
            throwError(() =>
              request.user !== undefined && isCustomerIdentityRequired(error)
                ? new ConflictException(CUSTOMER_IDENTITY_REQUIRED)
                : error,
            ),
          ),
        );
    }
    const gated = this.reflector.getAllAndOverride<boolean | undefined>(
      REQUIRES_GUEST_ORDER_SYNC,
      [context.getHandler(), context.getClass()],
    );
    if (gated === true) {
      throw syncRequired();
    }
    return next
      .handle()
      .pipe(
        catchError((error: unknown) =>
          throwError(() =>
            isCustomerIdentityRequired(error) ? syncRequired() : error,
          ),
        ),
      );
  }
}

function syncRequired(): ConflictException {
  return new ConflictException(GUEST_ORDER_SYNC_ERROR.REQUIRED);
}

function isCustomerIdentityRequired(error: unknown): boolean {
  if (
    !(error instanceof HttpException) ||
    error.getStatus() !== Number(HttpStatus.BAD_REQUEST)
  ) {
    return false;
  }
  const payload = error.getResponse();
  const message =
    typeof payload === 'string'
      ? payload
      : isRecord(payload)
        ? payload.message
        : undefined;
  return message === CUSTOMER_IDENTITY_REQUIRED_MESSAGE;
}

import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readGoogleMobileAttemptId } from '@app/auth/google-oauth';
import type { Request, Response } from 'express';
import {
  mobileAppLinkUrl,
  toMobileFailureCode,
} from '../mobile/google-mobile-links';
import {
  appendAuthFailureCode,
  resolveAuthFailureCode,
} from './auth-failure-redirect';

@Catch(HttpException)
@Injectable()
export class GoogleOAuthRedirectFilter implements ExceptionFilter {
  private readonly logger = new Logger(GoogleOAuthRedirectFilter.name);

  constructor(private readonly config: ConfigService) {}

  catch(exception: HttpException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = exception.getStatus();
    this.logger.warn(
      `Google OAuth callback failed status=${status} reason=${oauthFailureReason(exception)}`,
    );
    const mobileTarget = this.mobileFailureUrl(
      host.switchToHttp().getRequest<Request>(),
      status,
      oauthFailureReason(exception),
    );
    if (mobileTarget !== undefined) {
      response.setHeader('Cache-Control', 'no-store');
      response.redirect(302, mobileTarget);
      return;
    }
    const failureUrl = this.config.get<string>(
      'apiGateway.frontendAuthFailureUrl',
    );
    if (typeof failureUrl !== 'string' || failureUrl.length === 0) {
      response.status(status).json(exception.getResponse());
      return;
    }
    const errorCode = resolveAuthFailureCode(
      status,
      oauthFailureReason(exception),
    );
    let location = failureUrl;
    try {
      location = appendAuthFailureCode(failureUrl, errorCode);
    } catch {
      response.status(status).json(exception.getResponse());
      return;
    }
    response.redirect(302, location);
  }

  /** Only a verified mobile state (set by the OAuth guard) reaches the app. */
  private mobileFailureUrl(
    request: Request,
    status: number,
    reason: string,
  ): string | undefined {
    const attemptId = readGoogleMobileAttemptId(request);
    const base = this.config.get<string | undefined>(
      'apiGateway.mobileAppLinkBaseUrl',
    );
    if (attemptId === undefined || typeof base !== 'string' || base === '') {
      return undefined;
    }
    try {
      return mobileAppLinkUrl(base, attemptId, {
        error: toMobileFailureCode(resolveAuthFailureCode(status, reason)),
      });
    } catch {
      return undefined;
    }
  }
}

function oauthFailureReason(exception: HttpException): string {
  const body = exception.getResponse();
  if (typeof body === 'string' && body.length > 0) {
    return body;
  }
  if (typeof body === 'object' && body !== null && 'message' in body) {
    const message = body.message;
    if (typeof message === 'string' && message.length > 0) {
      return message;
    }
  }
  return exception.message;
}

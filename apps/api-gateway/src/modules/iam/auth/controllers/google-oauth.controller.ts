import {
  Controller,
  Get,
  Req,
  Res,
  UnauthorizedException,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { GoogleOAuthGuard } from '@app/auth/google-oauth';
import type { VerifiedGoogleOAuthIdentity } from '@app/auth/google-oauth';
import {
  readGoogleLinkIntentId,
  readGoogleMobileAttemptId,
} from '@app/auth/google-oauth';
import { Public, SkipResponseTransform } from '@app/common';
import type { Request, Response } from 'express';
import { AuthCookieService } from '../cookies/auth-cookie.service';
import { IamGrpcClient } from '../../clients/iam-grpc.client';
import { AuthRateLimit } from '../decorators/auth-rate-limit.decorator';
import { GoogleOAuthMobileStartFilter } from '../filters/google-oauth-mobile-start.filter';
import { GoogleOAuthRedirectFilter } from '../filters/google-oauth-redirect.filter';
import {
  isMobileLoginConfigured,
  mobileResultUrl,
} from '../mobile/google-mobile-links';

@ApiTags('Auth')
@Controller('auth')
export class GoogleOAuthController {
  constructor(
    private readonly iam: IamGrpcClient,
    private readonly cookies: AuthCookieService,
    private readonly config: ConfigService,
  ) {}

  @Get('google')
  @Public()
  @AuthRateLimit(20, 15)
  @SkipResponseTransform()
  @UseFilters(GoogleOAuthMobileStartFilter)
  @UseGuards(GoogleOAuthGuard)
  @ApiOperation({
    summary: 'Start Google OAuth Authorization Code flow',
    description:
      'Redirects to Google. With the optional attemptId (from POST /auth/google/mobile/start) the signed OAuth state is bound to that native login attempt; the system browser must keep cookies until the callback. An unknown or expired attempt redirects (302) to {MOBILE_APP_LINK_BASE_URL}/auth/error?reason=ATTEMPT_INVALID, or answers 400 with message MOBILE_LOGIN_UNAVAILABLE when the base URL is unset. 503 with message MOBILE_LOGIN_UNAVAILABLE when mobile login is not configured. Without attemptId the Web flow is unchanged.',
  })
  @ApiQuery({ name: 'attemptId', required: false })
  @ApiResponse({ status: 302, description: 'Redirect to Google' })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded' })
  @ApiResponse({
    status: 503,
    description: 'message MOBILE_LOGIN_UNAVAILABLE',
  })
  start(): void {
    return;
  }

  @Get('google/callback')
  @Public()
  @AuthRateLimit(20, 15)
  @SkipResponseTransform()
  @UseFilters(GoogleOAuthRedirectFilter)
  @UseGuards(GoogleOAuthGuard)
  @ApiOperation({
    summary:
      'Google OAuth callback; sets cookies and redirects to the frontend. Failures redirect to FRONTEND_AUTH_FAILURE_URL with an error query code. For a verified native-login state it sets no cookies and redirects (302, no-store) to the redirectUri chosen at start ({redirectUri}/{attemptId}?code=...) or, without one, to {MOBILE_APP_LINK_BASE_URL}/auth/{attemptId}?code=...; failures use ?error=ACCESS_DENIED|ACCOUNT_LOCKED|EMAIL_LINK_REQUIRED|...',
    description:
      'Staff (an active role other than CUSTOMER) sign in with password only. After Google verifies the identity and it matches the linked account, a Web or native login is refused with error=STAFF_GOOGLE_LOGIN_FORBIDDEN and a Google link completion with error=STAFF_GOOGLE_LINK_FORBIDDEN. Without FRONTEND_AUTH_FAILURE_URL the Web flow answers 403 with that message.',
  })
  @ApiResponse({
    status: 403,
    description:
      'message STAFF_GOOGLE_LOGIN_FORBIDDEN or STAFF_GOOGLE_LINK_FORBIDDEN (code FORBIDDEN), only when FRONTEND_AUTH_FAILURE_URL is unset; otherwise the same code is sent as the error query parameter',
  })
  async callback(
    @Req() request: Request & { user?: VerifiedGoogleOAuthIdentity },
    @Res() response: Response,
  ): Promise<void> {
    const identity = request.user;
    if (identity === undefined || identity.idToken.length === 0) {
      throw new UnauthorizedException();
    }

    const mobileAttemptId = readGoogleMobileAttemptId(request);
    if (mobileAttemptId !== undefined) {
      await this.redirectMobile(response, mobileAttemptId, identity.idToken);
      return;
    }

    const linkIntentId = readGoogleLinkIntentId(request);
    if (linkIntentId !== undefined) {
      const completed = await this.iam.completeGoogleLink(
        linkIntentId,
        identity.idToken,
      );
      if (
        completed.confirmationRequired &&
        completed.confirmationId.length > 0
      ) {
        response.redirect(302, this.confirmationUrl(completed.confirmationId));
        return;
      }
      response.redirect(302, this.successUrl());
      return;
    }

    const session = await this.iam.authenticateGoogle(identity.idToken);
    this.cookies.attachSession(
      response,
      session.refreshCredential,
      session.refreshExpiresInSeconds,
    );
    response.redirect(302, this.successUrl());
  }

  /** Native login: IAM mints a one-time code; no Web cookies are set. */
  private async redirectMobile(
    response: Response,
    attemptId: string,
    idToken: string,
  ): Promise<void> {
    const base = this.config.get<string | undefined>(
      'apiGateway.mobileAppLinkBaseUrl',
    );
    const allowlist =
      this.config.get<string[]>('apiGateway.mobileRedirectUris') ?? [];
    if (!isMobileLoginConfigured(base, allowlist)) {
      throw new UnauthorizedException();
    }
    const { code, redirectUri } = await this.iam.completeGoogleMobileLogin(
      attemptId,
      idToken,
    );
    const target = mobileResultUrl({
      attemptId,
      attemptRedirectUri: redirectUri,
      base,
      allowlist,
      params: { code },
    });
    if (target === undefined) {
      throw new UnauthorizedException();
    }
    response.setHeader('Cache-Control', 'no-store');
    response.redirect(302, target);
  }

  private successUrl(): string {
    return this.config.getOrThrow<string>('apiGateway.frontendAuthSuccessUrl');
  }

  private confirmationUrl(confirmationId: string): string {
    const url = new URL(
      this.config.getOrThrow<string>('apiGateway.frontendAuthFailureUrl'),
    );
    url.searchParams.set('error', 'google_email_confirmation_required');
    url.searchParams.set('confirmationId', confirmationId);
    return url.toString();
  }
}

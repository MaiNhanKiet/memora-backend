import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpException,
  Inject,
  Post,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { GOOGLE_OAUTH_OPTIONS } from '@app/auth/google-oauth';
import type { GoogleOAuthModuleOptions } from '@app/auth/google-oauth';
import { Public } from '@app/common';
import type { AuthSessionResponse } from '@app/contracts';
import type { Response } from 'express';
import { IamGrpcClient } from '../../clients/iam-grpc.client';
import { AuthCookieService } from '../cookies/auth-cookie.service';
import { AuthRateLimit } from '../decorators/auth-rate-limit.decorator';
import {
  ApiGoogleMobileExchangeDocs,
  ApiGoogleMobileStartDocs,
} from '../docs/google-mobile.swagger';
import { GoogleMobileExchangeRequestDto } from '../dto/request/google-mobile-exchange.request.dto';
import { GoogleMobileStartRequestDto } from '../dto/request/google-mobile-start.request.dto';
import type { AuthSessionResponseDto } from '../dto/response/auth-session.response.dto';
import type { GoogleMobileStartResponseDto } from '../dto/response/google-mobile-start.response.dto';
import { STAFF_GOOGLE_LOGIN_FORBIDDEN } from '../filters/auth-failure-redirect';
import { toAuthSessionHttp } from '../mappers/auth-http.mapper';
import {
  MOBILE_LOGIN_INVALID,
  MOBILE_LOGIN_UNAVAILABLE,
  MOBILE_REDIRECT_URI_NOT_ALLOWED,
  MOBILE_REDIRECT_URI_REQUIRED,
  isAllowedMobileRedirectUri,
  isMobileLoginConfigured,
  mobileAuthorizationUrl,
} from '../mobile/google-mobile-links';

@ApiTags('Auth')
@Controller('auth/google/mobile')
export class GoogleMobileAuthController {
  constructor(
    private readonly iam: IamGrpcClient,
    private readonly cookies: AuthCookieService,
    private readonly config: ConfigService,
    @Inject(GOOGLE_OAUTH_OPTIONS)
    private readonly googleOAuth: GoogleOAuthModuleOptions,
  ) {}

  @Post('start')
  @Public()
  @AuthRateLimit(20, 15)
  @HttpCode(201)
  @ApiGoogleMobileStartDocs()
  async start(
    @Body() body: GoogleMobileStartRequestDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<GoogleMobileStartResponseDto> {
    this.assertAvailable();
    const redirectUri = this.startRedirectUri(body.redirectUri);
    response.setHeader('Cache-Control', 'no-store');
    const started = await this.iam.startGoogleMobileLogin(
      body.codeChallenge,
      redirectUri,
    );
    return {
      attemptId: started.attemptId,
      authorizationUrl: mobileAuthorizationUrl(
        this.googleOAuth.callbackUrl,
        started.attemptId,
      ),
      expiresIn: started.expiresInSeconds,
    };
  }

  @Post('exchange')
  @Public()
  @AuthRateLimit(20, 15)
  @HttpCode(200)
  @ApiGoogleMobileExchangeDocs()
  async exchange(
    @Body() body: GoogleMobileExchangeRequestDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSessionResponseDto> {
    this.assertAvailable();
    response.setHeader('Cache-Control', 'no-store');
    let session: AuthSessionResponse;
    try {
      session = await this.iam.exchangeGoogleMobileLogin({
        attemptId: body.attemptId,
        code: body.code,
        codeVerifier: body.codeVerifier,
      });
    } catch (error: unknown) {
      throw toUniformFailure(error);
    }
    this.cookies.attachSession(
      response,
      session.refreshCredential,
      session.refreshExpiresInSeconds,
    );
    return toAuthSessionHttp(session);
  }

  private assertAvailable(): void {
    if (
      !this.googleOAuth.enabled ||
      !isMobileLoginConfigured(this.appLinkBase(), this.redirectAllowlist())
    ) {
      throw new ServiceUnavailableException(MOBILE_LOGIN_UNAVAILABLE);
    }
  }

  /** An app-chosen target must be allowlisted; without one the App Link base must exist. */
  private startRedirectUri(value: string | undefined): string | undefined {
    const redirectUri = value?.trim();
    if (redirectUri !== undefined && redirectUri.length > 0) {
      if (!isAllowedMobileRedirectUri(redirectUri, this.redirectAllowlist())) {
        throw new BadRequestException(MOBILE_REDIRECT_URI_NOT_ALLOWED);
      }
      return redirectUri;
    }
    const base = this.appLinkBase();
    if (base === undefined || base.length === 0) {
      throw new BadRequestException(MOBILE_REDIRECT_URI_REQUIRED);
    }
    return undefined;
  }

  private appLinkBase(): string | undefined {
    return this.config.get<string | undefined>(
      'apiGateway.mobileAppLinkBaseUrl',
    );
  }

  private redirectAllowlist(): string[] {
    return this.config.get<string[]>('apiGateway.mobileRedirectUris') ?? [];
  }
}

/**
 * Every business failure of the exchange looks the same to the caller, except the staff block,
 * which IAM raises only after the code and PKCE verifier matched.
 */
function toUniformFailure(error: unknown): Error {
  if (error instanceof HttpException) {
    const status = error.getStatus();
    if (status === 403 && error.message === STAFF_GOOGLE_LOGIN_FORBIDDEN) {
      return error;
    }
    if (status === 401 || status === 403 || status === 404 || status === 409) {
      return new UnauthorizedException(MOBILE_LOGIN_INVALID);
    }
  }
  return error instanceof Error ? error : new Error('Mobile exchange failed');
}

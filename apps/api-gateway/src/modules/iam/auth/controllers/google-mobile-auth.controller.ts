import {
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
import { toAuthSessionHttp } from '../mappers/auth-http.mapper';
import {
  MOBILE_LOGIN_INVALID,
  MOBILE_LOGIN_UNAVAILABLE,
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
    response.setHeader('Cache-Control', 'no-store');
    const started = await this.iam.startGoogleMobileLogin(body.codeChallenge);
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
    const base = this.config.get<string | undefined>(
      'apiGateway.mobileAppLinkBaseUrl',
    );
    if (!this.googleOAuth.enabled || base === undefined || base.length === 0) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: MOBILE_LOGIN_UNAVAILABLE,
        message: 'Mobile login is unavailable',
      });
    }
  }
}

/** Every business failure of the exchange looks the same to the caller. */
function toUniformFailure(error: unknown): Error {
  if (error instanceof HttpException) {
    const status = error.getStatus();
    if (status === 401 || status === 403 || status === 404 || status === 409) {
      return new UnauthorizedException({
        statusCode: 401,
        code: MOBILE_LOGIN_INVALID,
        message: 'Mobile login is invalid',
      });
    }
  }
  return error instanceof Error ? error : new Error('Mobile exchange failed');
}

import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleOAuthMobileAttemptInvalidException } from '@app/auth/google-oauth';
import { ERROR_CODES } from '@app/common';
import type { Response } from 'express';
import {
  MOBILE_LOGIN_UNAVAILABLE,
  mobileAppLinkAttemptInvalidUrl,
} from '../mobile/google-mobile-links';

/** GET /auth/google?attemptId=: an unusable attempt ends in a controlled error. */
@Catch(GoogleOAuthMobileAttemptInvalidException)
@Injectable()
export class GoogleOAuthMobileStartFilter implements ExceptionFilter {
  constructor(private readonly config: ConfigService) {}

  catch(
    exception: GoogleOAuthMobileAttemptInvalidException,
    host: ArgumentsHost,
  ) {
    const response = host.switchToHttp().getResponse<Response>();
    response.setHeader('Cache-Control', 'no-store');
    const base = this.config.get<string | undefined>(
      'apiGateway.mobileAppLinkBaseUrl',
    );
    if (typeof base === 'string' && base.length > 0) {
      response.redirect(302, mobileAppLinkAttemptInvalidUrl(base));
      return;
    }
    response.status(400).json({
      statusCode: 400,
      code: ERROR_CODES.BAD_REQUEST,
      message: MOBILE_LOGIN_UNAVAILABLE,
    });
  }
}

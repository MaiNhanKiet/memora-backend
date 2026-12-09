import { applyDecorators } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { AuthSessionResponseDto } from '../dto/response/auth-session.response.dto';
import { GoogleMobileStartResponseDto } from '../dto/response/google-mobile-start.response.dto';

const UNAVAILABLE =
  'message MOBILE_LOGIN_UNAVAILABLE (code SERVICE_UNAVAILABLE): Google OAuth is off, or neither MOBILE_APP_LINK_BASE_URL nor MOBILE_REDIRECT_URIS is configured';

export function ApiGoogleMobileStartDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Start a native (Android) Google login attempt',
      description:
        'Stores a PKCE S256 challenge and the optional redirectUri for 600 s and returns the Gateway URL to open with WebBrowser.openAuthSessionAsync (system browser / Custom Tab). After Google the Gateway redirects (302, no-store) to {redirectUri}/{attemptId}?code=... or ?error=...; without redirectUri to {MOBILE_APP_LINK_BASE_URL}/auth/{attemptId}?code=.... Never reuses Web cookies.',
    }),
    ApiSuccessResponse({
      type: GoogleMobileStartResponseDto,
      status: 201,
      description: 'Attempt created',
    }),
    ApiResponse({
      status: 400,
      description:
        'Invalid challenge or method; message MOBILE_REDIRECT_URI_NOT_ALLOWED: redirectUri does not match MOBILE_REDIRECT_URIS; message MOBILE_REDIRECT_URI_REQUIRED: redirectUri omitted and MOBILE_APP_LINK_BASE_URL unset',
    }),
    ApiResponse({ status: 429, description: 'Rate limit exceeded' }),
    ApiResponse({ status: 503, description: UNAVAILABLE }),
  );
}

export function ApiGoogleMobileExchangeDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Exchange the App Link code and PKCE verifier for a session',
      description:
        'Consumes the single-use code atomically and issues the same session as login: access token in the body, refresh/CSRF cookies in Set-Cookie. Response is Cache-Control: no-store.',
    }),
    ApiSuccessResponse({ type: AuthSessionResponseDto }),
    ApiResponse({ status: 400, description: 'Invalid request body' }),
    ApiResponse({
      status: 401,
      description:
        'message MOBILE_LOGIN_INVALID (code UNAUTHORIZED): wrong verifier, wrong/expired/used code or wrong attempt (uniform)',
    }),
    ApiResponse({
      status: 403,
      description:
        'message STAFF_GOOGLE_LOGIN_FORBIDDEN (code FORBIDDEN): the account holds an active staff role (any role other than CUSTOMER); staff sign in with password only. Returned only after the code and verifier matched; the code is consumed.',
    }),
    ApiResponse({ status: 429, description: 'Rate limit exceeded' }),
    ApiResponse({ status: 503, description: UNAVAILABLE }),
  );
}

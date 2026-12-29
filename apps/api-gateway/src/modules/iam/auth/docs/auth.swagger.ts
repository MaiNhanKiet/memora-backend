import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiExtraModels,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { LinkGoogleAccountRequestDto } from '../dto/request/link-google-account.request.dto';
import { AcceptedResponseDto } from '../dto/response/accepted.response.dto';
import { AuthSessionResponseDto } from '../dto/response/auth-session.response.dto';
import { GoogleLinkResponseDto } from '../dto/response/google-link.response.dto';
import { PublicUserResponseDto } from '../dto/response/public-user.response.dto';
import { RegisterChallengeResponseDto } from '../dto/response/register-challenge.response.dto';
import { ResendVerificationResponseDto } from '../dto/response/resend-verification.response.dto';
import { CSRF_HEADER_NAME } from '../cookies/auth-cookie.service';

const tooManyRequests = ApiResponse({
  status: 429,
  description: 'Rate limit, or the cooldown between two codes for one email',
});
const emailUnavailable = ApiResponse({
  status: 503,
  description: 'Email or session store unavailable',
});

export function ApiRegisterChallengeDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Start local registration and email a 6-digit code',
      description:
        'No account exists until POST /auth/register/confirm. With X-Guest-Access the guest profile itself becomes the account: same id, orders and verified phone. A guest who verified this email (POST /guest/email/verify, or at the counter) becomes the account as well, with their claims; with both, the two guests become one account.',
    }),
    ApiHeader({
      name: 'X-Guest-Access',
      required: false,
      description:
        'Guest access token of a verified guest. An invalid one is refused, never ignored.',
    }),
    ApiSuccessResponse({
      type: RegisterChallengeResponseDto,
      status: 202,
      description: 'Verification code sent',
    }),
    ApiResponse({ status: 400, description: 'Invalid body' }),
    ApiResponse({ status: 401, description: 'GUEST_ACCESS_INVALID' }),
    ApiResponse({
      status: 403,
      description: 'GUEST_PROFILE_LOCKED: the guest with this email is locked',
    }),
    ApiResponse({ status: 409, description: 'EMAIL_ALREADY_REGISTERED' }),
    tooManyRequests,
    emailUnavailable,
  );
}

export function ApiConfirmRegistrationDocs() {
  return applyDecorators(
    ApiAuthSessionDocs('Confirm registration with the emailed code'),
    ApiResponse({
      status: 400,
      description:
        'REGISTRATION_CODE_INVALID: wrong, used or expired code. 5 wrong codes delete the registration.',
    }),
    ApiResponse({
      status: 409,
      description:
        'EMAIL_ALREADY_REGISTERED: another registration took the email first. GUEST_PROFILE_CHANGED: the guest profile is no longer an active guest; register again.',
    }),
  );
}

export function ApiAuthSessionDocs(summary: string) {
  return applyDecorators(
    ApiOperation({ summary }),
    ApiSuccessResponse({ type: AuthSessionResponseDto }),
  );
}

export function ApiCookieCsrfDocs(summary: string) {
  return applyDecorators(
    ApiOperation({ summary }),
    ApiHeader({
      name: CSRF_HEADER_NAME,
      required: true,
      description: 'Must match the non-HttpOnly CSRF cookie',
    }),
  );
}

export function ApiAcceptedDocs(summary: string) {
  return applyDecorators(
    ApiOperation({ summary }),
    ApiSuccessResponse({ type: AcceptedResponseDto }),
  );
}

export function ApiResendVerificationDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Resend the registration verification code',
      description: 'The previous code stops working.',
    }),
    ApiSuccessResponse({ type: ResendVerificationResponseDto }),
    ApiResponse({
      status: 400,
      description: 'REGISTRATION_CODE_INVALID: unknown or expired registration',
    }),
    tooManyRequests,
    emailUnavailable,
  );
}

export function ApiLogoutDocs(summary: string) {
  return applyDecorators(ApiOperation({ summary }));
}

export function ApiLinkGoogleDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiExtraModels(GoogleLinkResponseDto, PublicUserResponseDto),
    ApiOperation({
      summary: 'Link Google to the authenticated MEMORA account',
      description: [
        'Send exactly one field.',
        '',
        '**1. Start linking.** Body is `{ "password": "..." }`.',
        'The API checks the current MEMORA password and returns `data.authorizationUrl`.',
        '`data.state` is also returned (single use, never the PKCE verifier) so a server-side client can correlate the callback; IAM keeps the matching record in Redis for the same TTL as the sign-in window.',
        'Open that URL in the browser. The Google callback links the account when the emails match.',
        'When the Google email differs, the browser is redirected to `FRONTEND_AUTH_FAILURE_URL` with `error=google_email_confirmation_required` and `confirmationId`.',
        '',
        '**2. Confirm a different Google email.** Body is `{ "confirmationId": "..." }`.',
        'Use the `confirmationId` from that redirect. The API returns `data.user` with `googleLinked` `true`.',
        'The id is one-time and expires after 5 minutes.',
        '',
        'An account with an staff role (any role other than `CUSTOMER`) cannot link Google: steps 1 and 2 return 403, and the Google callback redirects to `FRONTEND_AUTH_FAILURE_URL` with `error=STAFF_GOOGLE_LINK_FORBIDDEN`. An existing link is kept.',
      ].join('\n'),
    }),
    ApiBody({
      type: LinkGoogleAccountRequestDto,
      examples: {
        password: {
          summary: '1. Start with password',
          description: 'Returns data.authorizationUrl. Open it in the browser.',
          value: { password: 'CurrentPassword1!' },
        },
        confirmation: {
          summary: '2. Confirm a different Google email',
          description:
            'Send only the confirmationId from the redirect. Returns data.user.',
          value: {
            confirmationId: 'paste-confirmation-id-from-redirect',
          },
        },
      },
    }),
    ApiResponse({
      status: 200,
      description:
        'Password request returns authorizationUrl. Confirmation request returns the linked user.',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['statusCode', 'message', 'data'],
            properties: {
              statusCode: { type: 'number', example: 200 },
              message: { type: 'string', example: 'Google link accepted' },
              data: { $ref: getSchemaPath(GoogleLinkResponseDto) },
            },
          },
          examples: {
            started: {
              summary: '1. Started with password',
              value: {
                statusCode: 200,
                message: 'Google link accepted',
                data: {
                  state: 'example',
                  authorizationUrl:
                    'https://accounts.google.com/o/oauth2/v2/auth?state=example',
                },
              },
            },
            confirmed: {
              summary: '2. Confirmed a different Google email',
              value: {
                statusCode: 200,
                message: 'Google link accepted',
                data: {
                  user: {
                    id: '11111111-1111-4111-8111-111111111111',
                    fullName: 'Member',
                    accountType: 'REGISTERED',
                    status: 'ACTIVE',
                    email: 'member@example.com',
                    emailVerified: true,
                    emailVerifiedAt: '2026-10-19T02:00:00.000Z',
                    phoneVerified: false,
                    hasPassword: true,
                    googleLinked: true,
                    createdAt: '2026-10-19T02:00:00.000Z',
                    updatedAt: '2026-10-19T02:05:00.000Z',
                  },
                },
              },
            },
          },
        },
      },
    }),
    ApiResponse({
      status: 403,
      description:
        'message STAFF_GOOGLE_LINK_FORBIDDEN (code FORBIDDEN): the account holds an staff role (any role other than CUSTOMER); staff sign in with password only. Returned by the password step after the password check and by the confirmationId step.',
    }),
  );
}

export function ApiUnlinkGoogleDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary: 'Unlink Google from the authenticated MEMORA user',
    }),
    ApiSuccessResponse({ type: PublicUserResponseDto }),
  );
}

export function ApiChangePasswordDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({ summary: 'Change the password of the authenticated user' }),
  );
}

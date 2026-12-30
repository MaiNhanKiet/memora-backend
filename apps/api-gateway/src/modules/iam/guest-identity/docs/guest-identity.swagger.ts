import { applyDecorators } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  EmailCodeChallengeDto,
  GuestSessionResponseDto,
  GuestVerificationResponseDto,
} from '../dto/response/guest-identity.response.dto';

export function ApiCreateGuestSessionDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Create an anonymous guest session',
      description:
        'Issues a server-side guest session token for Guest Cart. Send it as the X-Guest-Session header on routes that accept guests. No user is created.',
    }),
    ApiSuccessResponse({
      type: GuestSessionResponseDto,
      status: 201,
      description: 'Guest session created',
    }),
    ApiResponse({ status: 429, description: 'Rate limit exceeded' }),
    ApiResponse({ status: 503, description: 'Session store unavailable' }),
  );
}

export function ApiSendGuestEmailCodeDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Email a 6-digit code to a guest',
      description:
        'For people without an account who order, or look up their orders and after-sales claims. The answer is the same for every address. A new code can be asked for after `retryAfterSeconds`; codes of a registration count as well.',
    }),
    ApiSuccessResponse({ type: EmailCodeChallengeDto }),
    ApiResponse({ status: 400, description: 'Invalid body' }),
    ApiResponse({
      status: 429,
      description: 'Too many codes for this email, or rate limit exceeded',
    }),
    ApiResponse({
      status: 503,
      description: 'Email or session store unavailable',
    }),
  );
}

export function ApiVerifyGuestEmailDocs() {
  return applyDecorators(
    ApiHeader({
      name: 'X-Guest-Session',
      required: false,
      description:
        'Guest Cart token to bind checkout at verification. Omit when verifying to look something up only.',
    }),
    ApiOperation({
      summary: 'Verify the email of a guest',
      description:
        'GUEST_VERIFIED finds or creates the guest profile of the email and returns a 24-hour guest access token (header X-Guest-Access) for the guest routes: orders, payments, delivery and claims. It is not a login token. ACCOUNT_EXISTS: the email belongs to an account; sign in instead. It has no user id and no access token.',
    }),
    ApiSuccessResponse({ type: GuestVerificationResponseDto }),
    ApiResponse({
      status: 400,
      description:
        'EMAIL_CODE_INVALID: wrong, used or expired. After 5 wrong tries the code is gone. Also an invalid body.',
    }),
    ApiResponse({ status: 401, description: 'Invalid X-Guest-Session' }),
    ApiResponse({
      status: 403,
      description: 'GUEST_PROFILE_LOCKED: the guest profile is not active',
    }),
    ApiResponse({ status: 429, description: 'Rate limit exceeded' }),
    ApiResponse({ status: 503, description: 'Session store unavailable' }),
  );
}

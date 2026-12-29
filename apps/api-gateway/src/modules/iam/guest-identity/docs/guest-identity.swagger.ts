import { applyDecorators } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  EmailCodeChallengeDto,
  GuestEmailResponseDto,
} from '../dto/response/guest-email.response.dto';
import {
  GuestSessionResponseDto,
  GuestVerificationResponseDto,
} from '../dto/response/guest-verification.response.dto';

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

export function ApiConfirmGuestVerificationDocs() {
  return applyDecorators(
    ApiHeader({
      name: 'X-Guest-Session',
      required: false,
      description:
        'Guest Cart token to bind checkout at verification. Omit when verifying to read existing orders only.',
    }),
    ApiOperation({
      summary: 'Verify the phone of a guest',
      description:
        'The client gets the SMS code through Firebase and sends the Firebase ID token here. GUEST_VERIFIED finds or creates the guest profile of the phone and returns a 24-hour guest access token; it is not a login token. ACCOUNT_EXISTS returns no user id and no access token.',
    }),
    ApiSuccessResponse({ type: GuestVerificationResponseDto }),
    ApiResponse({ status: 400, description: 'Invalid body' }),
    ApiResponse({
      status: 401,
      description:
        'PHONE_PROOF_INVALID: the Firebase token is invalid, too old, not from a phone sign-in or already used. Also an invalid X-Guest-Session.',
    }),
    ApiResponse({
      status: 403,
      description: 'GUEST_PROFILE_LOCKED: the guest profile is not active',
    }),
    ApiResponse({ status: 429, description: 'Rate limit exceeded' }),
    ApiResponse({
      status: 503,
      description:
        'PHONE_VERIFICATION_UNAVAILABLE: Firebase is not configured. Also when the session store is unavailable.',
    }),
  );
}

export function ApiSendGuestEmailCodeDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Email a 6-digit code to look up after-sales claims',
      description:
        'For people without an account who made a claim at the store. The answer is the same for every address. A new code can be asked for after `retryAfterSeconds`; codes of a registration count as well.',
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
    ApiOperation({
      summary: 'Verify the email of a guest',
      description:
        'GUEST_VERIFIED: the access token (header X-Guest-Access) opens `GET /after-sales/services` and the claims of this person, nothing else; every other guest route answers 401. ACCOUNT_EXISTS: sign in instead. NO_CLAIMS: nobody made a claim with this email.',
    }),
    ApiSuccessResponse({ type: GuestEmailResponseDto }),
    ApiResponse({
      status: 400,
      description:
        'EMAIL_CODE_INVALID: wrong, used or expired. After 5 wrong tries the code is gone. Also an invalid body.',
    }),
    ApiResponse({
      status: 403,
      description: 'GUEST_PROFILE_LOCKED: the guest profile is not active',
    }),
    ApiResponse({ status: 429, description: 'Rate limit exceeded' }),
    ApiResponse({ status: 503, description: 'Session store unavailable' }),
  );
}

import { applyDecorators } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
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

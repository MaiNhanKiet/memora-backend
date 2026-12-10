import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { GuestSessionResponseDto } from '../dto/response/guest-verification.response.dto';
import { GuestVerificationChallengeResponseDto } from '../dto/response/guest-verification.response.dto';
import { GuestVerificationProofResponseDto } from '../dto/response/guest-verification.response.dto';
import { LinkedGuestIdentityResponseDto } from '../dto/response/guest-verification.response.dto';
import { MyCustomerIdentityResponseDto } from '../dto/response/guest-verification.response.dto';
import { GuestOrderSummaryDto } from '../dto/response/guest-order-sync.response.dto';

const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});

export function ApiRequestGuestVerificationDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Request a guest email verification code',
      description:
        'Creates a challenge for a new guest identity. Does not reveal whether an email already exists and does not create a user.',
    }),
    ApiSuccessResponse({
      type: GuestVerificationChallengeResponseDto,
      status: 202,
      description: 'Verification code sent',
    }),
    ApiResponse({ status: 400, description: 'Invalid email' }),
    ApiResponse({ status: 429, description: 'Rate limit or resend cooldown' }),
    ApiResponse({
      status: 503,
      description: 'Email or session store unavailable',
    }),
  );
}

export function ApiCreateGuestSessionDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Create an anonymous guest session',
      description:
        'Issues a server-side guest session token for Guest Cart. Send it as the X-Guest-Session header on routes that accept guests. No user or customer identity is created.',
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
        'Guest Cart token to bind checkout at OTP confirmation. Omit when verifying to read existing orders only.',
    }),
    ApiOperation({
      summary: 'Confirm a guest email verification code',
      description:
        'Creates one verified guest identity and returns a short-lived link-account proof and a 24-hour guest access token. Neither is a login token.',
    }),
    ApiSuccessResponse({ type: GuestVerificationProofResponseDto }),
    ApiResponse({
      status: 400,
      description: 'Invalid, expired, or already used challenge',
    }),
    ApiResponse({ status: 429, description: 'Too many attempts' }),
    ApiResponse({ status: 503, description: 'Identity store unavailable' }),
  );
}

export function ApiGetMyCustomerIdentityDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary: 'Get the authenticated user primary customer identity',
      description:
        'guestOrderSync.status is PENDING when the account has no primary identity yet and its verified email has earlier guest orders: the customer must sync them (POST /identities/me/guest-orders/sync) before buying.',
    }),
    ApiSuccessResponse({ type: MyCustomerIdentityResponseDto }),
    unauthorized,
  );
}

const notPending = ApiResponse({
  status: 409,
  description:
    'GUEST_ORDER_SYNC_NOT_PENDING: the account has no guest order sync pending',
});

export function ApiListMyGuestOrdersDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary: 'List the earlier guest orders waiting to be synced',
      description:
        'Customer only, while guestOrderSync.status is PENDING. Lists the orders of the guest identity that IAM matched to the verified account email (order code, date, status, total, ring count). Read-only.',
    }),
    ApiSuccessResponse({
      type: GuestOrderSummaryDto,
      isArray: true,
      paginated: true,
    }),
    unauthorized,
    notPending,
    ApiResponse({ status: 503, description: 'Order service unavailable' }),
  );
}

export function ApiSyncMyGuestOrdersDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary: 'Sync the earlier guest orders into the account',
      description:
        'Customer only, while guestOrderSync.status is PENDING. Links the guest identity of the verified account email as the primary customer identity, so its orders, deliveries, claims and Memory belong to the account. No OTP. Revokes the guest access tokens of that identity. Takes effect on the next request with the same access token; no refresh is needed. Repeating the same requestId after success returns 200 with the same identity.',
    }),
    ApiSuccessResponse({ type: LinkedGuestIdentityResponseDto }),
    ApiResponse({ status: 400, description: 'Invalid requestId' }),
    unauthorized,
    notPending,
  );
}

export function ApiLinkGuestIdentityDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary: 'Link a verified guest identity to the authenticated user',
    }),
    ApiSuccessResponse({ type: LinkedGuestIdentityResponseDto }),
    unauthorized,
    ApiResponse({ status: 400, description: 'Invalid or expired guest proof' }),
    ApiResponse({ status: 403, description: 'Guest identity is not verified' }),
    ApiResponse({ status: 404, description: 'Customer identity not found' }),
    ApiResponse({
      status: 409,
      description:
        'Identity already linked or user already has a primary identity',
    }),
  );
}

import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { PublicUserResponseDto } from '../../auth/dto/response/public-user.response.dto';
import { UpdateMyProfileRequestDto } from '../dto/request/update-my-profile.request.dto';
import { VerifyMyPhoneRequestDto } from '../dto/request/verify-my-phone.request.dto';
import { MyPermissionsResponseDto } from '../dto/response/my-permissions.response.dto';
import { VerifyMyPhoneResponseDto } from '../dto/response/verify-my-phone.response.dto';

export function ApiGetMeDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary: 'Get the authenticated user',
      description:
        'Canonical current-user route. GET /api/v1/auth/me is removed.',
    }),
    ApiSuccessResponse({ type: PublicUserResponseDto }),
    ApiResponse({
      status: 401,
      description: 'Missing or invalid access token',
    }),
  );
}

const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});

export function ApiPatchMeDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiBody({ type: UpdateMyProfileRequestDto }),
    ApiOperation({
      summary: 'Update the authenticated user profile',
      description:
        'Accepts fullName only. The phone changes only through POST /me/phone/verify.',
    }),
    ApiSuccessResponse({ type: PublicUserResponseDto }),
    unauthorized,
    ApiResponse({
      status: 400,
      description: 'Invalid fullName, or any other field in the body',
    }),
    ApiResponse({ status: 404, description: 'User not found' }),
  );
}

export function ApiVerifyMyPhoneDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiBody({ type: VerifyMyPhoneRequestDto }),
    ApiOperation({
      summary: 'Verify the phone of the authenticated user',
      description: [
        'The client gets the SMS code through Firebase and sends the Firebase ID token here.',
        '',
        'When a guest profile owns the phone, the first call answers `CONSENT_REQUIRED` with the number of orders, designs and after-sales claims. Send the same token again with `mergeGuestData: true` to move them into the account; the guest profile is then deleted.',
      ].join('\n'),
    }),
    ApiSuccessResponse({ type: VerifyMyPhoneResponseDto }),
    ApiResponse({ status: 400, description: 'Invalid body' }),
    ApiResponse({
      status: 401,
      description:
        'Missing or invalid access token, or PHONE_PROOF_INVALID: the Firebase token is invalid, too old, not from a phone sign-in or already used',
    }),
    ApiResponse({
      status: 403,
      description: 'GUEST_PROFILE_LOCKED: the guest profile is not active',
    }),
    ApiResponse({
      status: 409,
      description:
        'PHONE_IN_USE: verified on another account. CUSTOMER_ACCOUNT_REQUIRED: a guest profile owns the phone and the caller is not a customer.',
    }),
    ApiResponse({ status: 429, description: 'Rate limit exceeded' }),
    ApiResponse({
      status: 503,
      description: 'PHONE_VERIFICATION_UNAVAILABLE: Firebase is not configured',
    }),
  );
}

export function ApiGetMyPermissionsDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary: 'Get the authenticated user effective roles and permissions',
      description:
        'Advisory for UI navigation. Backend guards remain the enforcement point.',
    }),
    ApiSuccessResponse({ type: MyPermissionsResponseDto }),
    unauthorized,
  );
}

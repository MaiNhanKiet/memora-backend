import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { AssignUserRoleRequestDto } from '../dto/request/assign-user-role.request.dto';
import { ProvisionUserRequestDto } from '../dto/request/provision-user.request.dto';
import { ResetUserPasswordRequestDto } from '../dto/request/reset-user-password.request.dto';
import { UpdateUserRequestDto } from '../dto/request/update-user.request.dto';
import { UpdateUserStatusRequestDto } from '../dto/request/update-user-status.request.dto';
import { AdminUserResponseDto } from '../dto/response/admin-user.response.dto';
import { ProvisionUserResponseDto } from '../dto/response/provision-user.response.dto';
import { ResetUserPasswordResponseDto } from '../dto/response/reset-user-password.response.dto';
import { UserAuthorizationResponseDto } from '../dto/response/user-authorization.response.dto';
import { UserRoleResponseDto } from '../dto/response/user-role.response.dto';
import { UserStatusResponseDto } from '../dto/response/user-status.response.dto';

const bearer = ApiBearerAuth('bearer');
const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});

function forbidden(permission: string) {
  return ApiResponse({
    status: 403,
    description: `Caller lacks ${permission}`,
  });
}

export function ApiListUsersDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'List user accounts for administration',
      description:
        'Requires permission `user.manage`. Optional `q` does a case-insensitive partial match on email, full name or phone, combined (AND) with the other filters; pagination total reflects the filtered set.',
    }),
    ApiSuccessResponse({
      type: AdminUserResponseDto,
      isArray: true,
      paginated: true,
    }),
    ApiResponse({
      status: 400,
      description:
        'Invalid page, limit, status, accountType, isStaff, roleCode, or q (2-100 chars)',
    }),
    unauthorized,
    forbidden('user.manage'),
  );
}

export function ApiGetUserDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Get one user account for administration',
      description: 'Requires permission `user.manage`.',
    }),
    ApiSuccessResponse({ type: AdminUserResponseDto }),
    ApiResponse({ status: 400, description: 'userId is not a UUID' }),
    unauthorized,
    forbidden('user.manage'),
    ApiResponse({ status: 404, description: 'User not found' }),
  );
}

export function ApiProvisionUserDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Provision a staff account',
      description:
        'Requires permissions `user.manage` and `role.manage`. CUSTOMER is rejected. Send `password` to choose the first password; without it IAM generates one and returns it once as initialPassword (Cache-Control: no-store).',
    }),
    ApiBody({ type: ProvisionUserRequestDto }),
    ApiSuccessResponse({ type: ProvisionUserResponseDto, status: 201 }),
    ApiResponse({
      status: 400,
      description: 'Invalid body, weak password or CUSTOMER role',
    }),
    unauthorized,
    forbidden('user.manage or role.manage'),
    ApiResponse({ status: 404, description: 'Role not found' }),
    ApiResponse({ status: 409, description: 'Email already in use' }),
  );
}

export function ApiResetUserPasswordDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Reset the password of a staff account',
      description:
        'Requires permission `user.manage`. Send `password` to choose the new password; without a body IAM generates one and returns it once (Cache-Control: no-store). Every session of that user ends at once. Staff accounts only (a role other than CUSTOMER); customers use POST /auth/password/forgot. You cannot reset your own password here (use POST /auth/password/change). The user signs in with it and should change it.',
    }),
    ApiBody({ type: ResetUserPasswordRequestDto, required: false }),
    ApiSuccessResponse({ type: ResetUserPasswordResponseDto }),
    ApiResponse({
      status: 400,
      description: 'userId is not a UUID, or a weak password',
    }),
    unauthorized,
    forbidden(
      'user.manage. CANNOT_MANAGE_OWN_ACCOUNT: the target is the caller. ADMIN_ROLE_REQUIRED: the target is an Admin and the caller is not',
    ),
    ApiResponse({ status: 404, description: 'User not found' }),
    ApiResponse({
      status: 409,
      description:
        'message STAFF_ACCOUNT_REQUIRED: the user has no role other than CUSTOMER',
    }),
  );
}

export function ApiUpdateUserDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Change the name or email of a staff account',
      description:
        'Requires permission `user.manage`. Send fullName, email or both. Staff accounts only; customers use PATCH /me. A new email counts as verified, ends every session of the user and cancels a password reset link sent to the old one. A phone is changed only by its owner (POST /me/phone/verify).',
    }),
    ApiBody({ type: UpdateUserRequestDto }),
    ApiSuccessResponse({ type: AdminUserResponseDto }),
    ApiResponse({
      status: 400,
      description: 'Invalid value, unknown field, or nothing to change',
    }),
    unauthorized,
    forbidden(
      'user.manage. CANNOT_MANAGE_OWN_ACCOUNT: the target is the caller. ADMIN_ROLE_REQUIRED: the target is an Admin and the caller is not',
    ),
    ApiResponse({ status: 404, description: 'User not found' }),
    ApiResponse({
      status: 409,
      description:
        'Email already in use, or message STAFF_ACCOUNT_REQUIRED: the user has no role other than CUSTOMER',
    }),
  );
}

export function ApiAssignUserRoleDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Assign one role to a user',
      description: 'Requires permission `role.manage`.',
    }),
    ApiBody({ type: AssignUserRoleRequestDto }),
    ApiSuccessResponse({ type: UserRoleResponseDto, status: 201 }),
    ApiResponse({ status: 400, description: 'Invalid userId or roleCode' }),
    unauthorized,
    forbidden(
      'role.manage. ADMIN_ROLE_REQUIRED: only an Admin gives the ADMIN role. CUSTOMER_ROLE_NOT_MANUAL: customers get their role at registration',
    ),
    ApiResponse({ status: 404, description: 'User or role not found' }),
    ApiResponse({
      status: 409,
      description:
        'The user already has the role. GUEST_CANNOT_HAVE_ROLE: the user is a guest.',
    }),
  );
}

export function ApiRevokeUserRoleDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Remove one role from a user',
      description: 'Requires permission `role.manage`.',
    }),
    ApiSuccessResponse({ type: UserRoleResponseDto }),
    ApiResponse({ status: 400, description: 'Invalid userId or roleCode' }),
    unauthorized,
    forbidden(
      'role.manage. CANNOT_REVOKE_OWN_ROLE: the target is the caller. ADMIN_ROLE_REQUIRED: only an Admin removes the ADMIN role. CUSTOMER_ROLE_NOT_MANUAL: CUSTOMER is not removed by hand',
    ),
    ApiResponse({
      status: 404,
      description: 'Role not found, or the user does not have it',
    }),
    ApiResponse({
      status: 409,
      description: 'LAST_ACTIVE_ADMIN: the last active Admin keeps the role',
    }),
  );
}

export function ApiUpdateUserStatusDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Change a user account status',
      description: 'Requires permission `user.manage`.',
    }),
    ApiBody({ type: UpdateUserStatusRequestDto }),
    ApiSuccessResponse({ type: UserStatusResponseDto }),
    ApiResponse({
      status: 409,
      description:
        'STATUS_CHANGED:<currentStatus> when expectedStatus differs from the current account status. LAST_ACTIVE_ADMIN: nobody else could manage accounts.',
    }),
    ApiResponse({ status: 400, description: 'Invalid userId or status' }),
    unauthorized,
    forbidden(
      'user.manage. CANNOT_MANAGE_OWN_ACCOUNT: the target is the caller. ADMIN_ROLE_REQUIRED: the target is an Admin and the caller is not',
    ),
    ApiResponse({ status: 404, description: 'User not found' }),
  );
}

export function ApiGetUserAuthorizationDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Read one user effective authorization',
      description: 'Requires permission `user.manage`.',
    }),
    ApiSuccessResponse({ type: UserAuthorizationResponseDto }),
    ApiResponse({ status: 400, description: 'userId is not a UUID' }),
    unauthorized,
    forbidden('user.manage'),
    ApiResponse({ status: 404, description: 'User not found' }),
  );
}

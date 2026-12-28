import { applyDecorators } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  RoleCatalogItemResponseDto,
  RolePermissionGrantResponseDto,
  RolePermissionsResponseDto,
} from '../dto/response/role-catalog.response.dto';

const bearer = ApiBearerAuth('bearer');
const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});

export function ApiListRolesDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'List the role catalog',
      description:
        'Requires `user.manage` or `role.manage`. Either permission is enough.',
    }),
    ApiSuccessResponse({ type: RoleCatalogItemResponseDto, isArray: true }),
    unauthorized,
    ApiResponse({
      status: 403,
      description: 'Caller has neither user.manage nor role.manage',
    }),
  );
}

export function ApiListRolePermissionsDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'List permission codes granted to one role',
      description: 'Requires permission `role.manage`.',
    }),
    ApiSuccessResponse({ type: RolePermissionsResponseDto }),
    unauthorized,
    ApiResponse({ status: 403, description: 'Caller lacks role.manage' }),
    ApiResponse({ status: 404, description: 'Role not found' }),
  );
}

export function ApiGrantRolePermissionDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Grant one catalog permission to a role',
      description: 'Requires permission `role.manage`.',
    }),
    ApiSuccessResponse({ type: RolePermissionGrantResponseDto, status: 201 }),
    unauthorized,
    ApiResponse({
      status: 400,
      description: 'Invalid role or permission code',
    }),
    ApiResponse({ status: 403, description: 'Caller lacks role.manage' }),
    ApiResponse({
      status: 404,
      description: 'Role, permission, or actor not found',
    }),
    ApiResponse({ status: 409, description: 'Grant already exists' }),
  );
}

export function ApiRevokeRolePermissionDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: 'Remove one permission grant from a role',
      description: 'Requires permission `role.manage`. Deletes the grant row.',
    }),
    ApiSuccessResponse({ type: RolePermissionGrantResponseDto }),
    unauthorized,
    ApiResponse({
      status: 400,
      description: 'Invalid role or permission code',
    }),
    ApiResponse({ status: 403, description: 'Caller lacks role.manage' }),
    ApiResponse({
      status: 404,
      description: 'Role, permission, or grant not found',
    }),
  );
}

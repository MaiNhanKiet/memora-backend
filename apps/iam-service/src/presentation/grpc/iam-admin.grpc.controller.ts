import { BadRequestException, Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  AssignUserRoleRequest,
  AssignUserRoleResponse,
  GetUserAuthorizationRequest,
  GetUserAuthorizationResponse,
  GetUserByIdRequest,
  ListActiveUserIdsByRoleRequest,
  ListActiveUserIdsByRoleResponse,
  ListPermissionsRequest,
  ListPermissionsResponse,
  GrantRolePermissionRequest,
  ListRolePermissionsRequest,
  ListRolePermissionsResponse,
  RevokeRolePermissionRequest,
  RolePermissionGrantResponse,
  ListRolesRequest,
  ListRolesResponse,
  ListUsersRequest,
  ListUsersResponse,
  ProvisionUserRequest,
  ProvisionUserResponse,
  ResetUserPasswordRequest,
  ResetUserPasswordResponse,
  RevokeUserRoleRequest,
  RevokeUserRoleResponse,
  UpdateUserRequest,
  UpdateUserStatusRequest,
  UpdateUserStatusResponse,
  UserResponse,
} from '@app/contracts';
import { CatalogAdminService } from '../../application/admin/catalog-admin.service';
import { UserAdminService } from '../../application/admin/user-admin.service';
import { UserRoleAdminService } from '../../application/admin/user-role-admin.service';
import {
  optionalText,
  requirePermissionCode,
  requireRoleCode,
  requireText,
  requireUserId,
} from './grpc-request';
import { InternalGrpcAuthGuard } from './internal-grpc-auth.guard';

@Controller()
@UseGuards(InternalGrpcAuthGuard)
export class IamAdminGrpcController {
  constructor(
    private readonly users: UserAdminService,
    private readonly userRoles: UserRoleAdminService,
    private readonly catalog: CatalogAdminService,
  ) {}

  @GrpcMethod('IamService', 'ListUsers')
  listUsers(request: ListUsersRequest): Promise<ListUsersResponse> {
    return this.users.listUsers({
      page: request.pagination?.page,
      limit: request.pagination?.limit,
      status: optionalText(request.status, 'Status', 20),
      query: optionalText(request.query, 'Query', 100),
      accountType: optionalText(request.accountType, 'Account type', 20),
      isStaff: request.isStaff,
      roleCode: optionalText(request.roleCode, 'Role code', 50),
    });
  }

  @GrpcMethod('IamService', 'GetUserById')
  async getUserById(request: GetUserByIdRequest): Promise<UserResponse> {
    return { user: await this.users.getUser(requireUserId(request.userId)) };
  }

  @GrpcMethod('IamService', 'UpdateUser')
  async updateUser(request: UpdateUserRequest): Promise<UserResponse> {
    return {
      user: await this.users.updateUser({
        userId: requireUserId(request.userId),
        actorUserId: requireUserId(request.actorUserId),
        ...(request.fullName === undefined
          ? {}
          : { fullName: requireText(request.fullName, 'Full name', 150) }),
        ...(request.email === undefined
          ? {}
          : { email: requireEmail(request.email) }),
      }),
    };
  }

  @GrpcMethod('IamService', 'UpdateUserStatus')
  updateUserStatus(
    request: UpdateUserStatusRequest,
  ): Promise<UpdateUserStatusResponse> {
    return this.users.updateUserStatus({
      userId: requireUserId(request.userId),
      status: requireStatus(request.status),
      actorUserId: requireUserId(request.actorUserId),
      ...(request.expectedStatus === undefined
        ? {}
        : { expectedStatus: requireStatus(request.expectedStatus) }),
    });
  }

  @GrpcMethod('IamService', 'ProvisionUser')
  provisionUser(request: ProvisionUserRequest): Promise<ProvisionUserResponse> {
    return this.users.provisionUser({
      email: requireEmail(request.email),
      fullName: requireText(request.fullName, 'Full name', 150),
      roleCode: requireRoleCode(request.roleCode),
      createdByUserId: requireUserId(request.createdByUserId),
      ...(request.password === undefined ? {} : { password: request.password }),
    });
  }

  @GrpcMethod('IamService', 'ResetUserPassword')
  resetUserPassword(
    request: ResetUserPasswordRequest,
  ): Promise<ResetUserPasswordResponse> {
    return this.users.resetUserPassword({
      userId: requireUserId(request.userId),
      actorUserId: requireUserId(request.actorUserId),
      ...(request.password === undefined ? {} : { password: request.password }),
    });
  }

  @GrpcMethod('IamService', 'ListRoles')
  listRoles(_request: ListRolesRequest): Promise<ListRolesResponse> {
    return this.catalog.listRoles();
  }

  @GrpcMethod('IamService', 'ListPermissions')
  listPermissions(
    _request: ListPermissionsRequest,
  ): Promise<ListPermissionsResponse> {
    return this.catalog.listPermissions();
  }

  @GrpcMethod('IamService', 'AssignUserRole')
  assignUserRole(
    request: AssignUserRoleRequest,
  ): Promise<AssignUserRoleResponse> {
    return this.userRoles.assignUserRole({
      userId: requireUserId(request.userId),
      roleCode: requireRoleCode(request.roleCode),
      assignedByUserId: requireUserId(request.assignedByUserId),
    });
  }

  @GrpcMethod('IamService', 'RevokeUserRole')
  revokeUserRole(
    request: RevokeUserRoleRequest,
  ): Promise<RevokeUserRoleResponse> {
    return this.userRoles.revokeUserRole({
      userId: requireUserId(request.userId),
      roleCode: requireRoleCode(request.roleCode),
      actorUserId: requireUserId(request.actorUserId),
    });
  }

  @GrpcMethod('IamService', 'ListActiveUserIdsByRole')
  listActiveUserIdsByRole(
    request: ListActiveUserIdsByRoleRequest,
  ): Promise<ListActiveUserIdsByRoleResponse> {
    return this.userRoles.listActiveUserIds(requireRoleCode(request.roleCode));
  }

  @GrpcMethod('IamService', 'GetUserAuthorization')
  getUserAuthorization(
    request: GetUserAuthorizationRequest,
  ): Promise<GetUserAuthorizationResponse> {
    return this.catalog.getUserAuthorization(requireUserId(request.userId));
  }

  @GrpcMethod('IamService', 'ListRolePermissions')
  listRolePermissions(
    request: ListRolePermissionsRequest,
  ): Promise<ListRolePermissionsResponse> {
    return this.catalog.listRolePermissions(requireRoleCode(request.roleCode));
  }

  @GrpcMethod('IamService', 'GrantRolePermission')
  grantRolePermission(
    request: GrantRolePermissionRequest,
  ): Promise<RolePermissionGrantResponse> {
    return this.catalog.grantRolePermission({
      roleCode: requireRoleCode(request.roleCode),
      permissionCode: requirePermissionCode(request.permissionCode),
      grantedByUserId: requireUserId(request.grantedByUserId),
    });
  }

  @GrpcMethod('IamService', 'RevokeRolePermission')
  revokeRolePermission(
    request: RevokeRolePermissionRequest,
  ): Promise<RolePermissionGrantResponse> {
    return this.catalog.revokeRolePermission({
      roleCode: requireRoleCode(request.roleCode),
      permissionCode: requirePermissionCode(request.permissionCode),
      revokedByUserId: requireUserId(request.revokedByUserId),
    });
  }
}

function requireStatus(value: string | undefined): string {
  const status = optionalText(value, 'Status', 20);
  if (status === undefined) {
    throw new BadRequestException('Status is required');
  }
  return status;
}

function requireEmail(value: string | undefined): string {
  return requireText(value, 'Email', 320).toLowerCase();
}

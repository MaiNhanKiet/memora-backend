import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '@app/auth';
import { SuccessResponse as HttpSuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import type { AuthenticatedPrincipal } from '@app/auth';
import { IamGrpcClient } from '../../clients/iam-grpc.client';
import {
  ApiAssignUserRoleDocs,
  ApiGetUserAuthorizationDocs,
  ApiGetUserDocs,
  ApiListUsersDocs,
  ApiProvisionUserDocs,
  ApiResetUserPasswordDocs,
  ApiRevokeUserRoleDocs,
  ApiUpdateUserDocs,
  ApiUpdateUserStatusDocs,
} from '../docs/user-management.swagger';
import { AssignUserRoleRequestDto } from '../dto/request/assign-user-role.request.dto';
import { GetUserParamsDto } from '../dto/request/get-user.request.dto';
import { ListUsersQueryDto } from '../dto/request/list-users.query.dto';
import { ProvisionUserRequestDto } from '../dto/request/provision-user.request.dto';
import { ResetUserPasswordRequestDto } from '../dto/request/reset-user-password.request.dto';
import { UpdateUserRequestDto } from '../dto/request/update-user.request.dto';
import { UpdateUserStatusRequestDto } from '../dto/request/update-user-status.request.dto';
import { UserRoleParamsDto } from '../dto/request/user-role.params.dto';
import type { AdminUserResponseDto } from '../dto/response/admin-user.response.dto';
import type { ProvisionUserResponseDto } from '../dto/response/provision-user.response.dto';
import type { ResetUserPasswordResponseDto } from '../dto/response/reset-user-password.response.dto';
import type { UserAuthorizationResponseDto } from '../dto/response/user-authorization.response.dto';
import type { UserRoleResponseDto } from '../dto/response/user-role.response.dto';
import type { UserStatusResponseDto } from '../dto/response/user-status.response.dto';
import {
  toAdminUserResponse,
  toProvisionUserResponse,
  toResetUserPasswordResponse,
} from '../mappers/user-management-http.mapper';
import { requireActorUserId } from '../utils/require-actor-user-id';

@ApiTags('IAM Users')
@Controller('admin/users')
export class UserManagementController {
  constructor(private readonly iam: IamGrpcClient) {}

  @Get()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiListUsersDocs()
  async listUsers(
    @Query() query: ListUsersQueryDto,
  ): Promise<HttpSuccessResponse<AdminUserResponseDto[]>> {
    const result = await this.iam.listUsers({
      pagination: toGrpcPagination(query),
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.q === undefined ? {} : { query: query.q }),
      ...(query.accountType === undefined
        ? {}
        : { accountType: query.accountType }),
      ...(query.isStaff === undefined ? {} : { isStaff: query.isStaff }),
      ...(query.roleCode === undefined ? {} : { roleCode: query.roleCode }),
    });
    return toPaginatedSuccessResponse({
      data: result.users.map(toAdminUserResponse),
      pagination: result.pagination,
    });
  }

  @Post()
  @RequirePermissions(PERMISSIONS.USER_MANAGE, PERMISSIONS.ROLE_MANAGE)
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  @ApiProvisionUserDocs()
  async provisionUser(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @Body() body: ProvisionUserRequestDto,
  ): Promise<ProvisionUserResponseDto> {
    return toProvisionUserResponse(
      await this.iam.provisionUser({
        email: body.email,
        fullName: body.fullName,
        roleCode: body.roleCode,
        createdByUserId: requireActorUserId(principal),
        ...(body.password ? { password: body.password } : {}),
      }),
    );
  }

  @Get(':userId/authorization')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiGetUserAuthorizationDocs()
  async getUserAuthorization(
    @Param() params: GetUserParamsDto,
  ): Promise<UserAuthorizationResponseDto> {
    return this.iam.getUserAuthorization(params.userId);
  }

  @Post(':userId/roles')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @HttpCode(201)
  @ApiAssignUserRoleDocs()
  async assignUserRole(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @Param() params: GetUserParamsDto,
    @Body() body: AssignUserRoleRequestDto,
  ): Promise<UserRoleResponseDto> {
    return this.iam.assignUserRole({
      userId: params.userId,
      roleCode: body.roleCode,
      assignedByUserId: requireActorUserId(principal),
    });
  }

  @Delete(':userId/roles/:roleCode')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiRevokeUserRoleDocs()
  async revokeUserRole(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @Param() params: UserRoleParamsDto,
  ): Promise<UserRoleResponseDto> {
    return this.iam.revokeUserRole({
      userId: params.userId,
      roleCode: params.roleCode,
      actorUserId: requireActorUserId(principal),
    });
  }

  @Patch(':userId/status')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiUpdateUserStatusDocs()
  async updateUserStatus(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @Param() params: GetUserParamsDto,
    @Body() body: UpdateUserStatusRequestDto,
  ): Promise<UserStatusResponseDto> {
    return this.iam.updateUserStatus({
      userId: params.userId,
      status: body.status,
      actorUserId: requireActorUserId(principal),
      ...(body.expectedStatus === undefined
        ? {}
        : { expectedStatus: body.expectedStatus }),
    });
  }

  @Post(':userId/password/reset')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiResetUserPasswordDocs()
  async resetUserPassword(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @Param() params: GetUserParamsDto,
    @Body() body: ResetUserPasswordRequestDto,
  ): Promise<ResetUserPasswordResponseDto> {
    return toResetUserPasswordResponse(
      await this.iam.resetUserPassword({
        userId: params.userId,
        actorUserId: requireActorUserId(principal),
        ...(body.password ? { password: body.password } : {}),
      }),
    );
  }

  @Get(':userId')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiGetUserDocs()
  async getUser(
    @Param() params: GetUserParamsDto,
  ): Promise<AdminUserResponseDto> {
    const result = await this.iam.getUserById(params.userId);
    return toAdminUserResponse(result.user);
  }

  @Patch(':userId')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiUpdateUserDocs()
  async updateUser(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @Param() params: GetUserParamsDto,
    @Body() body: UpdateUserRequestDto,
  ): Promise<AdminUserResponseDto> {
    const result = await this.iam.updateUser({
      userId: params.userId,
      actorUserId: requireActorUserId(principal),
      ...(body.fullName === undefined ? {} : { fullName: body.fullName }),
      ...(body.email === undefined ? {} : { email: body.email }),
    });
    return toAdminUserResponse(result.user);
  }
}

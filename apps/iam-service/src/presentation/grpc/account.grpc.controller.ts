import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  AccountType,
  GetCurrentUserRequest,
  GetMyAuthorizationRequest,
  GetUserAuthorizationResponse,
  UpdateMyProfileRequest,
  UserResponse,
} from '@app/contracts';
import { AuthenticationService } from '../../application/auth/authentication.service';
import { toPublicUserMessage } from '../../application/users/users.mapper';
import { UsersService } from '../../application/users/users.service';
import { optionalText, requireCredential } from './grpc-request';
import { InternalGrpcAuthGuard } from './internal-grpc-auth.guard';

@Controller()
@UseGuards(InternalGrpcAuthGuard)
export class AccountGrpcController {
  constructor(
    private readonly authentication: AuthenticationService,
    private readonly users: UsersService,
  ) {}

  @GrpcMethod('IamService', 'GetCurrentUser')
  async getCurrentUser(request: GetCurrentUserRequest): Promise<UserResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    return { user: toPublicUserMessage(principal.user) };
  }

  @GrpcMethod('IamService', 'UpdateMyProfile')
  async updateMyProfile(
    request: UpdateMyProfileRequest,
  ): Promise<UserResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    const user = await this.users.updateOwnProfile(principal.user.id, {
      fullName: optionalText(request.fullName, 'Full name', 150),
      phone:
        request.clearPhone === true
          ? null
          : optionalText(request.phone, 'Phone', 30),
    });
    return { user: toPublicUserMessage(user) };
  }

  @GrpcMethod('IamService', 'GetMyAuthorization')
  async getMyAuthorization(
    request: GetMyAuthorizationRequest,
  ): Promise<GetUserAuthorizationResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    return {
      userId: principal.user.id,
      status: principal.user.status,
      accountType: principal.user.accountType as AccountType,
      ...principal.authorization,
    };
  }
}

import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  AccountType,
  GetCurrentUserRequest,
  GetMyAuthorizationRequest,
  GetUserAuthorizationResponse,
  UpdateMyProfileRequest,
  UserResponse,
  VerifyMyPhoneRequest,
  VerifyMyPhoneResponse,
} from '@app/contracts';
import { AuthenticationService } from '../../application/auth/authentication.service';
import { PhoneVerificationService } from '../../application/users/phone-verification.service';
import { toPublicUserMessage } from '../../application/users/users.mapper';
import { UsersService } from '../../application/users/users.service';
import {
  requireCredential,
  requireFirebaseIdToken,
  requireText,
} from './grpc-request';
import { InternalGrpcAuthGuard } from './internal-grpc-auth.guard';

@Controller()
@UseGuards(InternalGrpcAuthGuard)
export class AccountGrpcController {
  constructor(
    private readonly authentication: AuthenticationService,
    private readonly users: UsersService,
    private readonly phones: PhoneVerificationService,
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
      fullName: requireText(request.fullName, 'Full name', 150),
    });
    return { user: toPublicUserMessage(user) };
  }

  @GrpcMethod('IamService', 'VerifyMyPhone')
  async verifyMyPhone(
    request: VerifyMyPhoneRequest,
  ): Promise<VerifyMyPhoneResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    const result = await this.phones.verifyMyPhone({
      account: {
        id: principal.user.id,
        roleCodes: principal.authorization.roleCodes,
      },
      firebaseIdToken: requireFirebaseIdToken(request.firebaseIdToken),
      mergeGuestData: request.mergeGuestData === true,
    });
    return result.status === 'VERIFIED'
      ? { ...result, user: toPublicUserMessage(result.user) }
      : { ...result, mergedGuestData: false };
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

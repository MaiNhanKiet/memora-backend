import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  AccessPrincipalResponse,
  AuthorizationDecisionResponse,
  CheckPermissionsRequest,
  CheckRolesRequest,
  CheckUserPermissionsRequest,
  ValidateAccessTokenRequest,
} from '@app/contracts';
import { AuthenticationService } from '../../application/auth/authentication.service';
import { AuthorizationService } from '../../application/authorization/authorization.service';
import { ROLE_CODE } from '../../application/constants/iam-auth';
import { requireCodes, requireCredential, requireUserId } from './grpc-request';
import { InternalGrpcAuthGuard } from './internal-grpc-auth.guard';

@Controller()
@UseGuards(InternalGrpcAuthGuard)
export class AuthorizationGrpcController {
  constructor(
    private readonly authentication: AuthenticationService,
    private readonly authorization: AuthorizationService,
  ) {}

  @GrpcMethod('IamService', 'ValidateAccessToken')
  async validateAccessToken(
    request: ValidateAccessTokenRequest,
  ): Promise<AccessPrincipalResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    const { user, authorization, claims } = principal;
    return {
      userId: user.id,
      tokenId: claims.jti,
      // Only accounts with a proven email hold a session.
      emailVerified: true,
      ...(authorization.roleCodes.includes(ROLE_CODE.CUSTOMER)
        ? { customerIdentityId: user.id }
        : {}),
    };
  }

  @GrpcMethod('IamService', 'CheckRoles')
  async checkRoles(
    request: CheckRolesRequest,
  ): Promise<AuthorizationDecisionResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    const allowed = await this.authorization.hasAnyRole(
      principal.user.id,
      requireCodes(request.roleCodes),
    );
    return { allowed, userId: principal.user.id };
  }

  @GrpcMethod('IamService', 'CheckPermissions')
  async checkPermissions(
    request: CheckPermissionsRequest,
  ): Promise<AuthorizationDecisionResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    const allowed = await this.authorization.hasAllPermissions(
      principal.user.id,
      requireCodes(request.permissionCodes),
    );
    return { allowed, userId: principal.user.id };
  }

  /** For a service that already has the verified actor and no credential of them. */
  @GrpcMethod('IamService', 'CheckUserPermissions')
  async checkUserPermissions(
    request: CheckUserPermissionsRequest,
  ): Promise<AuthorizationDecisionResponse> {
    const userId = requireUserId(request.userId);
    const allowed = await this.authorization.hasAllPermissions(
      userId,
      requireCodes(request.permissionCodes),
    );
    return { allowed, userId };
  }
}

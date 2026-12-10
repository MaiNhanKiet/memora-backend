import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  AccessPrincipalResponse,
  AuthorizationDecisionResponse,
  CheckPermissionsRequest,
  CheckRolesRequest,
  ValidateAccessTokenRequest,
} from '@app/contracts';
import { AuthenticationService } from '../../application/auth/authentication.service';
import { AuthorizationService } from '../../application/authorization/authorization.service';
import { CustomerIdentitiesService } from '../../application/users/customer-identities.service';
import { GuestOrderSyncService } from '../../application/users/guest-order-sync.service';
import { requireCodes, requireCredential } from './grpc-request';
import { InternalGrpcAuthGuard } from './internal-grpc-auth.guard';

@Controller()
@UseGuards(InternalGrpcAuthGuard)
export class AuthorizationGrpcController {
  constructor(
    private readonly authentication: AuthenticationService,
    private readonly authorization: AuthorizationService,
    private readonly identities: CustomerIdentitiesService,
    private readonly guestOrderSync: GuestOrderSyncService,
  ) {}

  @GrpcMethod('IamService', 'ValidateAccessToken')
  async validateAccessToken(
    request: ValidateAccessTokenRequest,
  ): Promise<AccessPrincipalResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    // Read per request, so a primary linked by a guest order sync shows on the next request.
    const identity = await this.identities.findPrimaryByUserId(
      principal.user.id,
    );
    const syncPending =
      identity === null &&
      (await this.guestOrderSync.findSyncableGuest(principal)) !== null;
    return {
      userId: principal.user.id,
      tokenId: principal.claims.jti,
      emailVerified: principal.emailVerified,
      ...(identity === null ? {} : { customerIdentityId: identity.id }),
      ...(syncPending ? { guestOrderSyncPending: true } : {}),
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
}

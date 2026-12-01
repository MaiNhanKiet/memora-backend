import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';

@Injectable()
export class ClaimQueueAccessService {
  constructor(private readonly permissions: IamGrpcPermissionResolver) {}

  async assertAllowed(user: AuthenticatedPrincipal): Promise<void> {
    if (
      (await this.permissions.hasAnyRole(user, ['STORE_STAFF'])) &&
      (await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.CLAIM_INTAKE,
      ]))
    )
      return;
    if (
      (await this.permissions.hasAnyRole(user, ['MANAGER'])) &&
      (await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.CLAIM_DECIDE,
      ]))
    )
      return;
    throw new ForbiddenException('Claim triage queue access is forbidden');
  }
}

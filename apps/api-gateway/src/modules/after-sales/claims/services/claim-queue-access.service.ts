import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';

/** The claim triage queue is open to intake (CLAIM_INTAKE) or decision (CLAIM_DECIDE) permission holders. */
@Injectable()
export class ClaimQueueAccessService {
  constructor(private readonly permissions: IamGrpcPermissionResolver) {}

  async assertCustomerAllowed(
    user: AuthenticatedPrincipal | undefined,
  ): Promise<void> {
    if (
      user &&
      !(await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.CLAIM_SUBMIT_OWN,
      ]))
    ) {
      throw new ForbiddenException('Claim access is forbidden');
    }
  }

  async assertAllowed(user: AuthenticatedPrincipal): Promise<void> {
    if (
      (await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.CLAIM_INTAKE,
      ])) ||
      (await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.CLAIM_DECIDE,
      ]))
    ) {
      return;
    }
    throw new ForbiddenException('Claim triage queue access is forbidden');
  }
}

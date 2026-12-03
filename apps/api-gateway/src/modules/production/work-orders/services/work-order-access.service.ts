import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';

/**
 * Picks the Work Order detail scope from permissions only (rule 10): planning a production
 * (PRODUCTION_PLAN) sees any Work Order, executing steps (PRODUCTION_STEP_EXECUTE) sees the
 * assigned ones. Operations enforces the assignment.
 */
@Injectable()
export class WorkOrderAccessService {
  constructor(private readonly permissions: IamGrpcPermissionResolver) {}

  async detailAccess(
    user: AuthenticatedPrincipal,
  ): Promise<'manager' | 'jeweler'> {
    if (
      await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.PRODUCTION_PLAN,
      ])
    ) {
      return 'manager';
    }
    if (
      await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.PRODUCTION_STEP_EXECUTE,
      ])
    ) {
      return 'jeweler';
    }
    throw new ForbiddenException('Work Order access is forbidden');
  }
}

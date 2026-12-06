import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';

@Injectable()
export class PickupCustomerAccess {
  constructor(private readonly permissions: IamGrpcPermissionResolver) {}

  async requirePermission(
    user: AuthenticatedPrincipal | undefined,
    permission: string,
  ) {
    if (
      user &&
      !(await this.permissions.hasAllPermissions(user, [permission]))
    ) {
      throw new ForbiddenException('Pickup access is forbidden');
    }
  }
}

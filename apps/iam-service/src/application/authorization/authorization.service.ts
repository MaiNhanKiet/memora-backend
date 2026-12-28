import { Injectable } from '@nestjs/common';
import type { RoleSummaryMessage } from '@app/contracts';
import { RolePermissionRepository } from '../../repositories/role-permission.repository';
import { UserRepository } from '../../repositories/user.repository';
import { UserRoleRepository } from '../../repositories/user-role.repository';
import { isActiveUserStatus } from '../constants/iam-status';

export type EffectiveAuthorization = {
  /** Sorted by code. */
  roles: RoleSummaryMessage[];
  roleCodes: string[];
  permissionCodes: string[];
};

const NO_ACCESS: EffectiveAuthorization = {
  roles: [],
  roleCodes: [],
  permissionCodes: [],
};

@Injectable()
export class AuthorizationService {
  constructor(
    private readonly users: UserRepository,
    private readonly userRoles: UserRoleRepository,
    private readonly rolePermissions: RolePermissionRepository,
  ) {}

  async hasAnyRole(userId: string, roleCodes: string[]): Promise<boolean> {
    const access = await this.getEffectiveAuthorization(userId);
    return roleCodes.some((code) => access.roleCodes.includes(code));
  }

  async hasAllPermissions(
    userId: string,
    permissionCodes: string[],
  ): Promise<boolean> {
    if (permissionCodes.length === 0) {
      return false;
    }
    const access = await this.getEffectiveAuthorization(userId);
    return permissionCodes.every((code) =>
      access.permissionCodes.includes(code),
    );
  }

  /** A user who is not ACTIVE has no roles and no permissions, whatever the tables say. */
  async getEffectiveAuthorization(
    userId: string,
  ): Promise<EffectiveAuthorization> {
    const user = await this.users.findById(userId);
    if (user === null || !isActiveUserStatus(user.status)) {
      return NO_ACCESS;
    }
    const roles = await this.userRoles.findRolesByUserId(userId);
    const permissions = await this.rolePermissions.findPermissionsByRoleIds(
      roles.map((role) => role.id),
    );
    return {
      roles: roles.map(({ code, name }) => ({ code, name })),
      roleCodes: roles.map((role) => role.code),
      permissionCodes: permissions.map((permission) => permission.code),
    };
  }
}

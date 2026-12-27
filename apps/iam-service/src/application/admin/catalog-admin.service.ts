import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AccountType,
  GetUserAuthorizationResponse,
  ListPermissionsResponse,
  ListRolePermissionsResponse,
  ListRolesResponse,
  RolePermissionGrantResponse,
} from '@app/contracts';
import { PERMISSIONS } from '@app/contracts';
import { isUniqueViolation } from '../../persistence/prisma/unique-violation';
import { AuthorizationService } from '../authorization/authorization.service';
import { PermissionRepository } from '../../repositories/permission.repository';
import { RoleRepository } from '../../repositories/role.repository';
import { RolePermissionRepository } from '../../repositories/role-permission.repository';
import { UserRepository } from '../../repositories/user.repository';
import { SecurityAuditService } from '../auth/security-audit.service';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import { ROLE_CODE } from '../constants/iam-auth';

/** Without it nobody could change grants again. */
const ADMIN_PROTECTED_PERMISSIONS: readonly string[] = [
  PERMISSIONS.ROLE_MANAGE,
];

/** Read or change other people's data, so a customer role never holds them. */
const CUSTOMER_FORBIDDEN_PERMISSIONS: readonly string[] = [
  PERMISSIONS.USER_MANAGE,
  PERMISSIONS.ROLE_MANAGE,
  PERMISSIONS.AUDIT_READ,
  PERMISSIONS.ORDER_READ,
  PERMISSIONS.CLAIM_INTAKE,
];

@Injectable()
export class CatalogAdminService {
  constructor(
    private readonly roles: RoleRepository,
    private readonly permissions: PermissionRepository,
    private readonly rolePermissions: RolePermissionRepository,
    private readonly users: UserRepository,
    private readonly authorization: AuthorizationService,
    private readonly audit: SecurityAuditService,
  ) {}

  async listRoles(): Promise<ListRolesResponse> {
    const rows = await this.roles.findAllOrdered();
    return {
      roles: rows.map((role) => ({
        code: role.code,
        name: role.name,
        ...(role.description === null ? {} : { description: role.description }),
      })),
    };
  }

  async listPermissions(): Promise<ListPermissionsResponse> {
    const rows = await this.permissions.findAllOrdered();
    return {
      permissions: rows.map((permission) => ({
        code: permission.code,
        ...(permission.description === null
          ? {}
          : { description: permission.description }),
      })),
    };
  }

  async listRolePermissions(
    roleCode: string,
  ): Promise<ListRolePermissionsResponse> {
    const role = await this.roles.findByCode(roleCode);
    if (role === null) {
      throw new NotFoundException('Role not found');
    }
    const permissions = await this.rolePermissions.findPermissionsByRoleIds([
      role.id,
    ]);
    return {
      roleCode: role.code,
      permissionCodes: permissions.map((permission) => permission.code),
    };
  }

  async getUserAuthorization(
    userId: string,
  ): Promise<GetUserAuthorizationResponse> {
    const user = await this.users.findById(userId);
    if (user === null) {
      throw new NotFoundException('User not found');
    }
    const effective =
      await this.authorization.getEffectiveAuthorization(userId);
    return {
      userId,
      status: user.status,
      accountType: user.accountType as AccountType,
      ...effective,
    };
  }

  async grantRolePermission(input: {
    roleCode: string;
    permissionCode: string;
    grantedByUserId: string;
  }): Promise<RolePermissionGrantResponse> {
    const role = await this.requireRole(input.roleCode);
    const permission = await this.requirePermission(input.permissionCode);
    if (
      role.code === ROLE_CODE.CUSTOMER &&
      CUSTOMER_FORBIDDEN_PERMISSIONS.includes(permission.code)
    ) {
      throw new ConflictException(
        `CUSTOMER_PERMISSION_FORBIDDEN:${permission.code}`,
      );
    }
    const actor = await this.users.findById(input.grantedByUserId);
    if (actor === null) {
      throw new NotFoundException('User not found');
    }
    try {
      await this.rolePermissions.grant(role.id, permission.id);
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Role permission grant already exists');
      }
      throw error;
    }
    this.audit.record({
      roleId: role.id,
      action: SECURITY_AUDIT_ACTION.ROLE_PERMISSION_GRANTED,
      actorUserId: actor.id,
      changes: { role: role.code, permission: [null, permission.code] },
    });
    return { roleCode: role.code, permissionCode: permission.code };
  }

  async revokeRolePermission(input: {
    roleCode: string;
    permissionCode: string;
    revokedByUserId: string;
  }): Promise<RolePermissionGrantResponse> {
    const role = await this.requireRole(input.roleCode);
    const permission = await this.requirePermission(input.permissionCode);
    if (
      role.code === ROLE_CODE.ADMIN &&
      ADMIN_PROTECTED_PERMISSIONS.includes(permission.code)
    ) {
      throw new ConflictException(
        `ADMIN_PERMISSION_PROTECTED:${permission.code}`,
      );
    }
    const actor = await this.users.findById(input.revokedByUserId);
    if (actor === null) {
      throw new NotFoundException('User not found');
    }
    if (!(await this.rolePermissions.revoke(role.id, permission.id))) {
      throw new NotFoundException('Role permission grant not found');
    }
    this.audit.record({
      roleId: role.id,
      action: SECURITY_AUDIT_ACTION.ROLE_PERMISSION_REVOKED,
      actorUserId: actor.id,
      changes: { role: role.code, permission: [permission.code, null] },
    });
    return { roleCode: role.code, permissionCode: permission.code };
  }

  private async requireRole(roleCode: string) {
    const role = await this.roles.findByCode(roleCode);
    if (role === null) {
      throw new NotFoundException('Role not found');
    }
    return role;
  }

  private async requirePermission(permissionCode: string) {
    const permission = await this.permissions.findByCode(permissionCode);
    if (permission === null) {
      throw new NotFoundException('Permission not found');
    }
    return permission;
  }
}

import { Injectable } from '@nestjs/common';
import type { Permission } from '../../generated/prisma/client';
import { PrismaService } from '../persistence/prisma/prisma.service';

/** A `role_permissions` row is a grant; revoking deletes it. */
@Injectable()
export class RolePermissionRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPermissionsByRoleIds(roleIds: string[]): Promise<Permission[]> {
    if (roleIds.length === 0) {
      return Promise.resolve([]);
    }
    return this.prisma.permission.findMany({
      where: { rolePermissions: { some: { roleId: { in: roleIds } } } },
      orderBy: { code: 'asc' },
    });
  }

  async grant(roleId: string, permissionId: string): Promise<void> {
    await this.prisma.rolePermission.create({ data: { roleId, permissionId } });
  }

  /** False when the role did not have the permission. */
  async revoke(roleId: string, permissionId: string): Promise<boolean> {
    const { count } = await this.prisma.rolePermission.deleteMany({
      where: { roleId, permissionId },
    });
    return count > 0;
  }
}

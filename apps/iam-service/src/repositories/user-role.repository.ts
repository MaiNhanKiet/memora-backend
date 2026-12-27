import { Injectable } from '@nestjs/common';
import type { Role } from '../../generated/prisma/client';
import { USER_STATUS } from '../application/constants/iam-status';
import { PrismaService } from '../persistence/prisma/prisma.service';

/** A `user_roles` row means the user has the role now; revoking deletes it. */
@Injectable()
export class UserRoleRepository {
  constructor(private readonly prisma: PrismaService) {}

  findRolesByUserId(userId: string): Promise<Role[]> {
    return this.prisma.role.findMany({
      where: { userRoles: { some: { userId } } },
      orderBy: { code: 'asc' },
    });
  }

  /** ACTIVE accounts with the role, oldest first. */
  async findActiveUserIdsByRoleCode(roleCode: string): Promise<string[]> {
    const users = await this.prisma.user.findMany({
      where: {
        status: USER_STATUS.ACTIVE,
        userRoles: { some: { role: { code: roleCode } } },
      },
      select: { id: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return users.map((user) => user.id);
  }

  async exists(userId: string, roleId: string): Promise<boolean> {
    const row = await this.prisma.userRole.findUnique({
      where: { userId_roleId: { userId, roleId } },
      select: { userId: true },
    });
    return row !== null;
  }
}

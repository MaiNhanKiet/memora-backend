import { Injectable } from '@nestjs/common';
import type { Role } from '../../generated/prisma/client';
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

  async exists(userId: string, roleId: string): Promise<boolean> {
    const row = await this.prisma.userRole.findUnique({
      where: { userId_roleId: { userId, roleId } },
      select: { userId: true },
    });
    return row !== null;
  }
}

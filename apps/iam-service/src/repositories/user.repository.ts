import { Injectable } from '@nestjs/common';
import { Prisma, type User } from '../../generated/prisma/client';
import { PrismaService } from '../persistence/prisma/prisma.service';

/** Escapes LIKE wildcards so user input is matched literally (Postgres default escape is backslash). */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function buildUserListWhere(input: {
  status?: string;
  query?: string;
}): Prisma.UserWhereInput {
  const where: Prisma.UserWhereInput = {};
  if (input.status !== undefined) {
    where.status = input.status;
  }
  if (input.query !== undefined) {
    const contains = escapeLikePattern(input.query);
    where.OR = [
      { email: { contains, mode: 'insensitive' } },
      { fullName: { contains, mode: 'insensitive' } },
    ];
  }
  return where;
}

@Injectable()
export class UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  findByGoogleSub(googleSub: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { googleSub },
    });
  }

  async findManyPaginated(input: {
    status?: string;
    query?: string;
    skip: number;
    take: number;
  }): Promise<{ rows: User[]; total: number }> {
    const where = buildUserListWhere(input);
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip: input.skip,
        take: input.take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);
    return { rows, total };
  }

  create(data: Prisma.UserUncheckedCreateInput): Promise<User> {
    return this.prisma.user.create({ data });
  }

  provisionLocalUserWithRole(input: {
    email: string;
    fullName: string;
    passwordHash: string;
    createdByUserId: string;
    roleId: string;
  }): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const user = await tx.user.create({
        data: {
          email: input.email,
          fullName: input.fullName,
          passwordHash: input.passwordHash,
          authProvider: 'LOCAL',
          status: 'ACTIVE',
          emailVerifiedAt: now,
          createdByUserId: input.createdByUserId,
        },
      });
      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: input.roleId,
          assignedByUserId: input.createdByUserId,
        },
      });
      await tx.securityAuditEvent.create({
        data: {
          userId: user.id,
          action: 'role_assigned',
          outcome: 'success',
          metadata: { roleId: input.roleId },
        },
      });
      return user;
    });
  }

  createWithRoleAssignment(
    data: Prisma.UserUncheckedCreateInput,
    roleId: string,
  ): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data });
      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId,
        },
      });
      await tx.securityAuditEvent.create({
        data: {
          userId: user.id,
          action: 'role_assigned',
          outcome: 'success',
          metadata: { roleId },
        },
      });
      return user;
    });
  }

  async deleteWithAssignments(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.securityAuditEvent.deleteMany({ where: { userId: id } });
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.user.delete({ where: { id } });
    });
  }

  updateById(id: string, data: Prisma.UserUncheckedUpdateInput): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data,
    });
  }

  attachGoogleAccount(
    userId: string,
    googleSub: string,
    emailDiffers: boolean,
  ): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          googleSub,
          authProvider: 'HYBRID',
        },
      });
      await tx.securityAuditEvent.create({
        data: {
          userId,
          action: 'google_account_linked',
          outcome: 'success',
          metadata: { emailDiffers },
        },
      });
      return user;
    });
  }

  detachGoogleAccount(userId: string): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          googleSub: null,
          authProvider: 'LOCAL',
        },
      });
      await tx.securityAuditEvent.create({
        data: {
          userId,
          action: 'google_account_unlinked',
          outcome: 'success',
          metadata: {},
        },
      });
      return user;
    });
  }
}

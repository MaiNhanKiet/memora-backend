import { Injectable } from '@nestjs/common';
import { Prisma, type User } from '../../generated/prisma/client';
import { PrismaService } from '../persistence/prisma/prisma.service';

/** Escapes LIKE wildcards so user input is matched literally (Postgres default escape is backslash). */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export type UserAccountType = 'STAFF' | 'FORMER_STAFF' | 'CUSTOMER';

const CUSTOMER_ROLE_CODE = 'CUSTOMER';
/** Any assignment of a role other than CUSTOMER (system or custom staff roles). */
const STAFF_ROLE: Prisma.UserRoleWhereInput = {
  role: { code: { not: CUSTOMER_ROLE_CODE } },
};

/** Account type from all assignments (active and revoked) of one user. */
export function userAccountTypeOf(
  assignments: readonly { revokedAt: Date | null; role: { code: string } }[],
): UserAccountType {
  const staff = assignments.filter((a) => a.role.code !== CUSTOMER_ROLE_CODE);
  if (staff.some((a) => a.revokedAt === null)) return 'STAFF';
  return staff.length > 0 ? 'FORMER_STAFF' : 'CUSTOMER';
}

function accountTypeWhere(accountType: UserAccountType): Prisma.UserWhereInput {
  switch (accountType) {
    case 'STAFF':
      return { userRoles: { some: { ...STAFF_ROLE, revokedAt: null } } };
    case 'FORMER_STAFF':
      return {
        AND: [
          { userRoles: { none: { ...STAFF_ROLE, revokedAt: null } } },
          { userRoles: { some: { ...STAFF_ROLE, revokedAt: { not: null } } } },
        ],
      };
    case 'CUSTOMER':
      return { userRoles: { none: STAFF_ROLE } };
  }
}

export function buildUserListWhere(input: {
  status?: string;
  query?: string;
  accountType?: UserAccountType;
}): Prisma.UserWhereInput {
  const where: Prisma.UserWhereInput = {};
  if (input.accountType !== undefined) {
    where.AND = [accountTypeWhere(input.accountType)];
  }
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

export type UserWithRoleAssignments = User & {
  userRoles: { revokedAt: Date | null; role: { code: string } }[];
};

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

  /** Account type of one user, by the same rule as the admin `accountType` filter. */
  async findAccountTypeById(userId: string): Promise<UserAccountType> {
    const assignments = await this.prisma.userRole.findMany({
      where: { userId },
      select: { revokedAt: true, role: { select: { code: true } } },
    });
    return userAccountTypeOf(assignments);
  }

  async findManyPaginated(input: {
    status?: string;
    query?: string;
    accountType?: UserAccountType;
    skip: number;
    take: number;
  }): Promise<{ rows: UserWithRoleAssignments[]; total: number }> {
    const where = buildUserListWhere(input);
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip: input.skip,
        take: input.take,
        orderBy: { createdAt: 'desc' },
        include: {
          userRoles: {
            select: { revokedAt: true, role: { select: { code: true } } },
          },
        },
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

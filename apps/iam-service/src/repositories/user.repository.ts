import { Injectable } from '@nestjs/common';
import type { AccountType } from '@app/contracts';
import { ACCOUNT_TYPE } from '../application/constants/iam-status';
import { Prisma, type User } from '../../generated/prisma/client';
import { PrismaService } from '../persistence/prisma/prisma.service';
import { moveGuestData } from './guest-merge.repository';

const CUSTOMER_ROLE_CODE = 'CUSTOMER';
/** Staff = has a role other than CUSTOMER. V3 keeps no revoked role rows. */
const STAFF_ROLE: Prisma.UserRoleWhereInput = {
  role: { code: { not: CUSTOMER_ROLE_CODE } },
};

/** Escapes LIKE wildcards so user input is matched literally (Postgres default escape is backslash). */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export type UserListFilter = {
  status?: string;
  /** Matched against email and full name. */
  query?: string;
  /** The same query as a stored phone (or part of one); absent when it cannot be a phone. */
  phoneQuery?: string;
  accountType?: AccountType;
  isStaff?: boolean;
  roleCode?: string;
};

export function buildUserListWhere(
  input: UserListFilter,
): Prisma.UserWhereInput {
  const roles: Prisma.UserWhereInput[] = [];
  if (input.isStaff !== undefined) {
    roles.push({
      userRoles: input.isStaff ? { some: STAFF_ROLE } : { none: STAFF_ROLE },
    });
  }
  if (input.roleCode !== undefined) {
    roles.push({ userRoles: { some: { role: { code: input.roleCode } } } });
  }
  const where: Prisma.UserWhereInput = {};
  if (roles.length > 0) {
    where.AND = roles;
  }
  if (input.status !== undefined) {
    where.status = input.status;
  }
  if (input.accountType !== undefined) {
    where.accountType = input.accountType;
  }
  if (input.query !== undefined) {
    const contains = escapeLikePattern(input.query);
    where.OR = [
      { email: { contains, mode: 'insensitive' } },
      { fullName: { contains, mode: 'insensitive' } },
      ...(input.phoneQuery === undefined
        ? []
        : [{ phone: { contains: input.phoneQuery } }]),
    ];
  }
  return where;
}

export type UserWithRoleCodes = User & {
  userRoles: { role: { code: string } }[];
};

const WITH_ROLE_CODES = {
  userRoles: { select: { role: { select: { code: true } } } },
} as const satisfies Prisma.UserInclude;

export type NewAccount = {
  fullName: string;
  /** Lower-case and proven by the caller (code or Google). */
  email: string;
  /** What the person said, not proven. */
  phone?: string;
  passwordHash?: string;
  googleSub?: string;
  lastLoginAt?: Date;
};

@Injectable()
export class UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByIdWithRoleCodes(id: string): Promise<UserWithRoleCodes | null> {
    return this.prisma.user.findUnique({
      where: { id },
      include: WITH_ROLE_CODES,
    });
  }

  /**
   * An email belongs to a user only once it is proven, so unverified emails never match.
   * Raw SQL uses `users_email_verified_uq`; Prisma's insensitive filter would be an ILIKE,
   * where `_` in an email is a wildcard.
   */
  async findByVerifiedEmail(email: string): Promise<User | null> {
    const [row] = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM iam.users
      WHERE lower(email) = lower(${email}) AND email_verified_at IS NOT NULL
    `;
    return row === undefined ? null : this.findById(row.id);
  }

  findByGoogleSub(googleSub: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { googleSub } });
  }

  async hasStaffRole(userId: string): Promise<boolean> {
    const role = await this.prisma.userRole.findFirst({
      where: { userId, ...STAFF_ROLE },
      select: { roleId: true },
    });
    return role !== null;
  }

  async findManyPaginated(
    input: UserListFilter & { skip: number; take: number },
  ): Promise<{ rows: UserWithRoleCodes[]; total: number }> {
    const where = buildUserListWhere(input);
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip: input.skip,
        take: input.take,
        // id breaks ties, so a user never shows on two pages.
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: WITH_ROLE_CODES,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { rows, total };
  }

  /** Creates a REGISTERED user with a proven email and one role. */
  createAccount(account: NewAccount, roleId: string): Promise<User> {
    return this.prisma.user.create({
      data: {
        ...account,
        accountType: 'REGISTERED',
        emailVerifiedAt: new Date(),
        userRoles: { create: { roleId } },
      },
    });
  }

  /**
   * Turns a GUEST row into an account; the id stays. `absorbedGuestId`: the guest who
   * proved the email of the account, when that is another row; it is merged into this one. Returns null
   * when a row is no longer an ACTIVE guest (merged, upgraded or locked since the registration started).
   */
  upgradeGuest(
    guestUserId: string,
    { phone, ...account }: NewAccount,
    roleId: string,
    absorbedGuestId?: string,
  ): Promise<User | null> {
    const ids = [guestUserId, ...(absorbedGuestId ? [absorbedGuestId] : [])];
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM iam.users
        WHERE id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
          AND account_type = 'GUEST' AND status = 'ACTIVE'
        ORDER BY id
        FOR UPDATE
      `;
      if (locked.length !== ids.length) {
        return null;
      }
      if (absorbedGuestId !== undefined) {
        await moveGuestData(tx, absorbedGuestId, guestUserId);
        await tx.$executeRaw`DELETE FROM iam.users WHERE id = ${absorbedGuestId}::uuid`;
      }
      return tx.user.update({
        where: { id: guestUserId },
        data: {
          ...account,
          ...(phone === undefined ? {} : { phone, phoneVerifiedAt: null }),
          accountType: 'REGISTERED',
          emailVerifiedAt: new Date(),
          userRoles: { create: { roleId } },
        },
      });
    });
  }

  /** For a guest without a phone. What the person said, not proven. */
  async fillGuestPhone(id: string, phone: string): Promise<void> {
    await this.prisma.user.updateMany({
      where: { id, accountType: ACCOUNT_TYPE.GUEST, phone: null },
      data: { phone },
    });
  }

  /** `phone` is what the person said, not proven. */
  createGuestByVerifiedEmail(guest: {
    email: string;
    fullName: string;
    phone?: string;
  }): Promise<User> {
    return this.prisma.user.create({
      data: {
        ...guest,
        accountType: ACCOUNT_TYPE.GUEST,
        emailVerifiedAt: new Date(),
      },
    });
  }

  updateById(id: string, data: Prisma.UserUncheckedUpdateInput): Promise<User> {
    return this.prisma.user.update({ where: { id }, data });
  }
}

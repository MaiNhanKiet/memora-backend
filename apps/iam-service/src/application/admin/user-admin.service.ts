import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  computeTotalPages,
  getPaginationOffset,
  normalizePagination,
} from '@app/common';
import {
  ACCOUNT_TYPES,
  IAM_ERROR,
  USER_STATUSES,
  type AccountType,
  type ListUsersResponse,
  type ProvisionUserResponse,
  type PublicUserMessage,
  type ResetUserPasswordResponse,
  type UpdateUserStatusResponse,
  type UserStatus,
} from '@app/contracts';
import { AuthenticationService } from '../auth/authentication.service';
import {
  assertValidPassword,
  normalizeEmail,
  normalizeFullName,
  toPhoneSearch,
} from '../auth/identity-input';
import { PasswordHasher } from '../auth/password-hasher';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import { SecurityAuditService } from '../auth/security-audit.service';
import { ROLE_CODE } from '../constants/iam-auth';
import { USER_STATUS } from '../constants/iam-status';
import { PrismaService } from '../../persistence/prisma/prisma.service';
import {
  PURPOSE_PASSWORD_RESET,
  RedisPurposeTokenStore,
} from '../../persistence/redis/purpose-token.store';
import {
  IAM_UNIQUE,
  violatedUniqueConstraint,
} from '../../persistence/prisma/unique-violation';
import {
  UserRepository,
  type UserWithRoleCodes,
} from '../../repositories/user.repository';
import { RoleRepository } from '../../repositories/role.repository';
import { toPublicUser, toPublicUserMessage } from '../users/users.mapper';
import { IamAdminPolicyService } from './iam-admin-policy.service';
import { lockLastActiveAdmin } from './last-active-admin.lock';
import { randomBytes } from 'node:crypto';

@Injectable()
export class UserAdminService {
  constructor(
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
    private readonly authentication: AuthenticationService,
    private readonly passwordHasher: PasswordHasher,
    private readonly policy: IamAdminPolicyService,
    private readonly prisma: PrismaService,
    private readonly securityAudit: SecurityAuditService,
    private readonly purposeTokens: RedisPurposeTokenStore,
  ) {}

  async listUsers(input: {
    page?: number;
    limit?: number;
    status?: string;
    query?: string;
    accountType?: string;
    isStaff?: boolean;
    roleCode?: string;
  }): Promise<ListUsersResponse> {
    const status = parseOptionalUserStatus(input.status);
    const accountType = parseOptionalAccountType(input.accountType);
    const roleCode = parseOptionalRoleCode(input.roleCode);
    const { page, limit } = normalizePagination(input);
    const { skip, take } = getPaginationOffset(page, limit);
    const { rows, total } = await this.users.findManyPaginated({
      ...(status === undefined ? {} : { status }),
      ...(input.query === undefined
        ? {}
        : { query: input.query, phoneQuery: toPhoneSearch(input.query) }),
      ...(accountType === undefined ? {} : { accountType }),
      ...(input.isStaff === undefined ? {} : { isStaff: input.isStaff }),
      ...(roleCode === undefined ? {} : { roleCode }),
      skip,
      take,
    });
    return {
      users: rows.map(toAdminUserMessage),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  async getUser(userId: string): Promise<PublicUserMessage> {
    const user = await this.users.findByIdWithRoleCodes(userId);
    if (user === null) {
      throw new NotFoundException('User not found');
    }
    return toAdminUserMessage(user);
  }

  async updateUserStatus(input: {
    userId: string;
    status: string;
    actorUserId: string;
    expectedStatus?: string;
  }): Promise<UpdateUserStatusResponse> {
    const nextStatus = parseRequiredUserStatus(input.status);
    const expectedStatus =
      input.expectedStatus === undefined
        ? undefined
        : parseRequiredUserStatus(input.expectedStatus);
    this.policy.assertNotOwnAccount(input.actorUserId, input.userId);
    const user = await this.users.findByIdWithRoleCodes(input.userId);
    if (user === null) {
      throw new NotFoundException('User not found');
    }
    await this.assertActorCanManage(input.actorUserId, roleCodesOf(user));

    const removesSession = nextStatus !== USER_STATUS.ACTIVE;

    if (user.status !== nextStatus) {
      const previousStatus = await this.prisma.$transaction(async (tx) => {
        if (removesSession) {
          await lockLastActiveAdmin(tx);
          await this.policy.assertCanRemoveActiveAdminFromUser(user.id, tx);
        }
        const current = await tx.user.findUnique({ where: { id: user.id } });
        if (current === null) {
          throw new NotFoundException('User not found');
        }
        if (current.status === nextStatus) {
          return undefined;
        }
        if (expectedStatus !== undefined) {
          // Compare-and-set: only an actual change is recorded below.
          const changed = await tx.user.updateMany({
            where: { id: current.id, status: expectedStatus },
            data: { status: nextStatus },
          });
          if (changed.count !== 1) {
            const latest = await tx.user.findUnique({
              where: { id: current.id },
              select: { status: true },
            });
            throw new ConflictException(
              `STATUS_CHANGED:${latest?.status ?? current.status}`,
            );
          }
        } else {
          await tx.user.update({
            where: { id: current.id },
            data: { status: nextStatus },
          });
        }
        return current.status;
      });
      // After commit (plan platform-audit B4): the queue never sees a rolled-back change.
      if (previousStatus !== undefined) {
        this.securityAudit.record({
          userId: user.id,
          action: SECURITY_AUDIT_ACTION.USER_STATUS_CHANGED,
          actorUserId: input.actorUserId,
          metadata: {
            previousStatus,
            nextStatus,
            actorUserId: input.actorUserId,
          },
        });
      }
    }

    // Also when the status did not change: it finishes a request that failed half way.
    if (removesSession) {
      await this.authentication.logoutAll(user.id);
    }

    return { userId: user.id, status: nextStatus };
  }

  async provisionUser(input: {
    email: string;
    fullName: string;
    roleCode: string;
    createdByUserId: string;
    password?: string;
  }): Promise<ProvisionUserResponse> {
    if (input.roleCode === ROLE_CODE.CUSTOMER) {
      throw new BadRequestException('Role code is invalid');
    }
    await this.assertActorCanManage(input.createdByUserId, [input.roleCode]);
    const role = await this.roles.findByCode(input.roleCode);
    if (role === null) {
      throw new NotFoundException('Role not found');
    }
    const email = normalizeEmail(input.email);
    const fullName = normalizeFullName(input.fullName);
    if ((await this.users.findByVerifiedEmail(email)) !== null) {
      throw new ConflictException('Email already in use');
    }

    const { password, generated } = choosePassword(input.password);
    const passwordHash = await this.passwordHasher.hash(password);

    try {
      // The Admin vouches for the email of a staff account, so it counts as verified.
      const created = await this.users.createAccount(
        { email, fullName, passwordHash },
        role.id,
      );
      this.securityAudit.record({
        userId: created.id,
        action: SECURITY_AUDIT_ACTION.ROLE_ASSIGNED,
        actorUserId: input.createdByUserId,
        metadata: { roleId: role.id },
      });

      return {
        userId: created.id,
        email,
        status: created.status,
        roleCode: role.code,
        ...(generated ? { initialPassword: password } : {}),
      };
    } catch (error: unknown) {
      if (violatedUniqueConstraint(error) === IAM_UNIQUE.VERIFIED_EMAIL) {
        throw new ConflictException('Email already in use');
      }
      throw error;
    }
  }

  /**
   * Name and email of a staff account. A customer edits their own profile, and a phone changes
   * only with a phone proof (`POST /me/phone/verify`).
   */
  async updateUser(input: {
    userId: string;
    actorUserId: string;
    fullName?: string;
    email?: string;
  }): Promise<PublicUserMessage> {
    if (input.fullName === undefined && input.email === undefined) {
      throw new BadRequestException('fullName or email is required');
    }
    const user = await this.requireManageableStaff(input);
    const fullName =
      input.fullName === undefined
        ? user.fullName
        : normalizeFullName(input.fullName);
    const email =
      input.email === undefined ? user.email : normalizeEmail(input.email);
    const newEmail = email !== null && email !== user.email ? email : undefined;
    if (newEmail === undefined && fullName === user.fullName) {
      return toAdminUserMessage(user);
    }

    if (newEmail !== undefined) {
      const owner = await this.users.findByVerifiedEmail(newEmail);
      if (owner !== null && owner.id !== user.id) {
        throw new ConflictException('Email already in use');
      }
      // Whoever reads the old mailbox keeps neither a reset link nor a session. Before the write:
      // if Redis fails, nothing changed and the same request can be sent again.
      await this.purposeTokens.revokeForUser(PURPOSE_PASSWORD_RESET, user.id);
      await this.authentication.logoutAll(user.id);
    }
    try {
      await this.users.updateById(user.id, {
        fullName,
        // The Admin vouches for the email, as in `provisionUser`.
        ...(newEmail === undefined
          ? {}
          : { email: newEmail, emailVerifiedAt: new Date() }),
      });
    } catch (error: unknown) {
      if (violatedUniqueConstraint(error) === IAM_UNIQUE.VERIFIED_EMAIL) {
        throw new ConflictException('Email already in use');
      }
      throw error;
    }
    this.securityAudit.record({
      userId: user.id,
      action: SECURITY_AUDIT_ACTION.USER_PROFILE_UPDATED,
      actorUserId: input.actorUserId,
      // Field names only: the audit never carries an email.
      metadata: {
        changed: [
          ...(fullName === user.fullName ? [] : ['fullName']),
          ...(newEmail === undefined ? [] : ['email']),
        ].join(','),
      },
    });
    return this.getUser(user.id);
  }

  /**
   * Admin reset of a staff password (decision 10/12/2026): the password the Admin chose, or a
   * random one returned once. Every session of the user is revoked. Customers use the forgot-password flow; an Admin
   * changes their own password through the change-password flow.
   */
  async resetUserPassword(input: {
    userId: string;
    actorUserId: string;
    password?: string;
  }): Promise<ResetUserPasswordResponse> {
    const user = await this.requireManageableStaff(input);
    const { password, generated } = choosePassword(input.password);
    const passwordHash = await this.passwordHasher.hash(password);
    await this.users.updateById(user.id, { passwordHash });
    this.securityAudit.record({
      userId: user.id,
      action: SECURITY_AUDIT_ACTION.PASSWORD_CHANGED,
      actorUserId: input.actorUserId,
      metadata: { resetBy: 'ADMIN', actorUserId: input.actorUserId },
    });
    await this.authentication.logoutAll(user.id);

    return {
      userId: user.id,
      ...(generated ? { temporaryPassword: password } : {}),
    };
  }

  /** A staff account that is not the caller's own; an Admin only for a caller with the ADMIN role. */
  private async requireManageableStaff(input: {
    userId: string;
    actorUserId: string;
  }): Promise<UserWithRoleCodes> {
    this.policy.assertNotOwnAccount(input.actorUserId, input.userId);
    const user = await this.users.findByIdWithRoleCodes(input.userId);
    if (user === null) {
      throw new NotFoundException('User not found');
    }
    const roleCodes = roleCodesOf(user);
    if (roleCodes.every((code) => code === ROLE_CODE.CUSTOMER)) {
      throw new ConflictException(IAM_ERROR.STAFF_ACCOUNT_REQUIRED);
    }
    await this.assertActorCanManage(input.actorUserId, roleCodes);
    return user;
  }

  /**
   * Same rule as assigning ADMIN: `user.manage` alone must not be enough to create, change or
   * lock an Admin, or to receive the new password of one.
   */
  private async assertActorCanManage(
    actorUserId: string,
    targetRoleCodes: readonly string[],
  ): Promise<void> {
    if (!targetRoleCodes.includes(ROLE_CODE.ADMIN)) return;
    const actor = await this.users.findByIdWithRoleCodes(actorUserId);
    this.policy.assertCanManageRole(
      ROLE_CODE.ADMIN,
      actor === null ? [] : roleCodesOf(actor),
    );
  }
}

function roleCodesOf(user: Pick<UserWithRoleCodes, 'userRoles'>): string[] {
  return user.userRoles.map((assignment) => assignment.role.code).sort();
}

function parseOptionalRoleCode(value: string | undefined): string | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  const normalized = value.trim();
  if (!/^[A-Z][A-Z0-9_]{1,49}$/.test(normalized)) {
    throw new BadRequestException('Role code is invalid');
  }
  return normalized;
}

function toAdminUserMessage({
  userRoles,
  ...user
}: UserWithRoleCodes): PublicUserMessage {
  return {
    ...toPublicUserMessage(toPublicUser(user)),
    roleCodes: roleCodesOf({ userRoles }),
  };
}

function parseOptionalAccountType(
  value: string | undefined,
): AccountType | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  const accountType = ACCOUNT_TYPES.find((type) => type === value.trim());
  if (accountType === undefined) {
    throw new BadRequestException('Account type is invalid');
  }
  return accountType;
}

function parseOptionalUserStatus(
  value: string | undefined,
): string | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  return parseRequiredUserStatus(value);
}

function parseRequiredUserStatus(value: string): UserStatus {
  const status = USER_STATUSES.find((known) => known === value.trim());
  if (status === undefined) {
    throw new BadRequestException('Status is invalid');
  }
  return status;
}

/** The password the Admin typed (same rule as registration), or a random one. */
function choosePassword(chosen: string | undefined): {
  password: string;
  generated: boolean;
} {
  if (chosen === undefined) {
    return {
      password: randomBytes(18).toString('base64url'),
      generated: true,
    };
  }
  assertValidPassword(chosen);
  return { password: chosen, generated: false };
}

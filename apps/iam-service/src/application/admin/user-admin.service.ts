import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import {
  computeTotalPages,
  getPaginationOffset,
  normalizePagination,
} from '@app/common';
import type {
  ListUsersResponse,
  ProvisionUserResponse,
  ResetUserPasswordResponse,
  UpdateUserStatusResponse,
} from '@app/contracts';
import { AuthenticationService } from '../auth/authentication.service';
import { PasswordHasher } from '../auth/password-hasher';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import { SecurityAuditService } from '../auth/security-audit.service';
import { USER_STATUS, type UserStatus } from '../constants/iam-status';
import { PrismaService } from '../../persistence/prisma/prisma.service';
import {
  UserRepository,
  userAccountTypeOf,
  type UserAccountType,
} from '../../repositories/user.repository';
import { RoleRepository } from '../../repositories/role.repository';
import { toPublicUser } from '../users/users.mapper';
import { toPublicUserMessage } from './admin-message.mapper';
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
  ) {}

  async listUsers(input: {
    page?: number;
    limit?: number;
    status?: string;
    query?: string;
    accountType?: string;
    roleCode?: string;
  }): Promise<ListUsersResponse> {
    const status = parseOptionalUserStatus(input.status);
    const accountType = parseOptionalAccountType(input.accountType);
    const roleCode = parseOptionalRoleCode(input.roleCode);
    const { page, limit } = normalizePagination(input);
    const { skip, take } = getPaginationOffset(page, limit);
    const { rows, total } = await this.users.findManyPaginated({
      ...(status === undefined ? {} : { status }),
      ...(input.query === undefined ? {} : { query: input.query }),
      ...(accountType === undefined ? {} : { accountType }),
      ...(roleCode === undefined ? {} : { roleCode }),
      skip,
      take,
    });
    return {
      users: rows.map(({ userRoles, ...user }) => ({
        ...toPublicUserMessage(toPublicUser(user)),
        accountType: userAccountTypeOf(userRoles),
        roleCodes: [
          ...new Set(
            userRoles
              .filter((assignment) => assignment.revokedAt === null)
              .map((assignment) => assignment.role.code),
          ),
        ].sort(),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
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
    const user = await this.users.findById(input.userId);
    if (user === null) {
      throw new NotFoundException('User not found');
    }

    const removesSession =
      nextStatus === USER_STATUS.LOCKED || nextStatus === USER_STATUS.DISABLED;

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
  }): Promise<ProvisionUserResponse> {
    if (input.roleCode === 'CUSTOMER') {
      throw new BadRequestException('Role code is invalid');
    }
    const role = await this.roles.findByCode(input.roleCode);
    if (role === null || !role.isActive) {
      throw new NotFoundException('Role not found');
    }
    const existing = await this.users.findByEmail(input.email);
    if (existing !== null) {
      throw new ConflictException('Email already in use');
    }

    const initialPassword = generateInitialPassword();
    const passwordHash = await this.passwordHasher.hash(initialPassword);

    try {
      const created = await this.users.provisionLocalUserWithRole({
        email: input.email,
        fullName: input.fullName,
        passwordHash,
        createdByUserId: input.createdByUserId,
        roleId: role.id,
      });
      this.securityAudit.record({
        userId: created.id,
        action: SECURITY_AUDIT_ACTION.ROLE_ASSIGNED,
        actorUserId: input.createdByUserId,
        metadata: { roleId: role.id },
      });

      return {
        userId: created.id,
        email: created.email,
        status: created.status,
        roleCode: role.code,
        initialPassword,
      };
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already in use');
      }
      throw error;
    }
  }

  /**
   * Admin reset of a staff password (decision 10/12/2026): a random temporary password returned
   * once, every session of the user revoked. Customers use the forgot-password flow; an Admin
   * changes their own password through the change-password flow.
   */
  async resetUserPassword(input: {
    userId: string;
    actorUserId: string;
  }): Promise<ResetUserPasswordResponse> {
    if (input.userId === input.actorUserId) {
      throw new ForbiddenException('CANNOT_RESET_OWN_PASSWORD');
    }
    const user = await this.users.findById(input.userId);
    if (user === null) {
      throw new NotFoundException('User not found');
    }
    const accountType = await this.users.findAccountTypeById(user.id);
    if (accountType !== 'STAFF') {
      throw new ConflictException('STAFF_ACCOUNT_REQUIRED');
    }

    const temporaryPassword = generateInitialPassword();
    const passwordHash = await this.passwordHasher.hash(temporaryPassword);
    await this.users.updateById(user.id, { passwordHash });
    this.securityAudit.record({
      userId: user.id,
      action: SECURITY_AUDIT_ACTION.PASSWORD_CHANGED,
      actorUserId: input.actorUserId,
      metadata: { resetBy: 'ADMIN', actorUserId: input.actorUserId },
    });
    await this.authentication.logoutAll(user.id);

    return { userId: user.id, temporaryPassword };
  }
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

function parseOptionalAccountType(
  value: string | undefined,
): UserAccountType | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  const normalized = value.trim();
  if (
    normalized !== 'STAFF' &&
    normalized !== 'FORMER_STAFF' &&
    normalized !== 'CUSTOMER'
  ) {
    throw new BadRequestException('Account type is invalid');
  }
  return normalized;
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
  const normalized = value.trim();
  if (
    normalized !== USER_STATUS.ACTIVE &&
    normalized !== USER_STATUS.LOCKED &&
    normalized !== USER_STATUS.DISABLED
  ) {
    throw new BadRequestException('Status is invalid');
  }
  return normalized;
}

function generateInitialPassword(): string {
  return randomBytes(18).toString('base64url');
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

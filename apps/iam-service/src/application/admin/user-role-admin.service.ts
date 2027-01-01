import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  IAM_ERROR,
  type AssignUserRoleResponse,
  type ListActiveUserIdsByRoleResponse,
  type RevokeUserRoleResponse,
} from '@app/contracts';
import { PrismaService } from '../../persistence/prisma/prisma.service';
import { isUniqueViolation } from '../../persistence/prisma/unique-violation';
import { RoleRepository } from '../../repositories/role.repository';
import { UserRoleRepository } from '../../repositories/user-role.repository';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import { SecurityAuditService } from '../auth/security-audit.service';
import { ROLE_CODE } from '../constants/iam-auth';
import { ACCOUNT_TYPE } from '../constants/iam-status';
import { IamAdminPolicyService } from './iam-admin-policy.service';
import { lockLastActiveAdmin } from './last-active-admin.lock';

@Injectable()
export class UserRoleAdminService {
  constructor(
    private readonly roles: RoleRepository,
    private readonly userRoles: UserRoleRepository,
    private readonly policy: IamAdminPolicyService,
    private readonly prisma: PrismaService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  /** Internal: who gets a notice sent to a role. Empty for an unknown role. */
  async listActiveUserIds(
    roleCode: string,
  ): Promise<ListActiveUserIdsByRoleResponse> {
    return {
      userIds: await this.userRoles.findActiveUserIdsByRoleCode(roleCode),
    };
  }

  async assignUserRole(input: {
    userId: string;
    roleCode: string;
    assignedByUserId: string;
  }): Promise<AssignUserRoleResponse> {
    this.policy.assertRoleIsManual(input.roleCode);
    await this.assertActorCanManage(input.assignedByUserId, input.roleCode);
    const role = await this.requireRole(input.roleCode);

    try {
      await this.prisma.$transaction(async (tx) => {
        // The lock stops a merge from deleting this row while the role is written.
        const [user] = await tx.$queryRaw<{ accountType: string }[]>`
          SELECT account_type AS "accountType" FROM iam.users
          WHERE id = ${input.userId}::uuid FOR UPDATE
        `;
        if (user === undefined) {
          throw new NotFoundException('User not found');
        }
        if (user.accountType === ACCOUNT_TYPE.GUEST) {
          throw new ConflictException(IAM_ERROR.GUEST_CANNOT_HAVE_ROLE);
        }
        await tx.userRole.create({
          data: { userId: input.userId, roleId: role.id },
        });
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Active role assignment already exists');
      }
      throw error;
    }
    this.securityAudit.record({
      userId: input.userId,
      action: SECURITY_AUDIT_ACTION.ROLE_ASSIGNED,
      actorUserId: input.assignedByUserId,
      changes: { role: [null, role.code] },
    });
    return { userId: input.userId, roleCode: role.code };
  }

  async revokeUserRole(input: {
    userId: string;
    roleCode: string;
    actorUserId: string;
  }): Promise<RevokeUserRoleResponse> {
    this.policy.assertRoleIsManual(input.roleCode);
    this.policy.assertNotSelfRevoke(input.actorUserId, input.userId);
    await this.assertActorCanManage(input.actorUserId, input.roleCode);
    const role = await this.requireRole(input.roleCode);

    await this.prisma.$transaction(async (tx) => {
      if (role.code === ROLE_CODE.ADMIN) {
        await lockLastActiveAdmin(tx);
        await this.policy.assertCanRemoveActiveAdminFromUser(input.userId, tx);
      }
      const { count } = await tx.userRole.deleteMany({
        where: { userId: input.userId, roleId: role.id },
      });
      if (count === 0) {
        throw new NotFoundException('User does not have this role');
      }
    });
    this.securityAudit.record({
      userId: input.userId,
      action: SECURITY_AUDIT_ACTION.ROLE_REVOKED,
      actorUserId: input.actorUserId,
      changes: { role: [role.code, null] },
    });
    return { userId: input.userId, roleCode: role.code };
  }

  private async assertActorCanManage(actorUserId: string, roleCode: string) {
    if (roleCode !== ROLE_CODE.ADMIN) return;
    const roles = await this.userRoles.findRolesByUserId(actorUserId);
    this.policy.assertCanManageRole(
      roleCode,
      roles.map((role) => role.code),
    );
  }

  private async requireRole(roleCode: string) {
    const role = await this.roles.findByCode(roleCode);
    if (role === null) {
      throw new NotFoundException('Role not found');
    }
    return role;
  }
}

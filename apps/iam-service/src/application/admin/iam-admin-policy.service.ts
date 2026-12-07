import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';

const ACTIVE_USER_STATUS = 'ACTIVE';
const ADMIN_ROLE_CODE = 'ADMIN';

const CUSTOMER_ROLE_CODE = 'CUSTOMER';

/** Role assignment policy (G02c). Messages are stable codes for the Gateway and the UI. */
@Injectable()
export class IamAdminPolicyService {
  /** CUSTOMER comes from registration; nobody assigns or revokes it by hand. */
  assertRoleIsManual(roleCode: string): void {
    if (roleCode === CUSTOMER_ROLE_CODE) {
      throw new ForbiddenException('CUSTOMER_ROLE_NOT_MANUAL');
    }
  }

  /** Only a caller who holds an active ADMIN role may assign or revoke ADMIN. */
  assertCanManageRole(
    roleCode: string,
    actorRoleCodes: readonly string[],
  ): void {
    if (
      roleCode === ADMIN_ROLE_CODE &&
      !actorRoleCodes.includes(ADMIN_ROLE_CODE)
    ) {
      throw new ForbiddenException('ADMIN_ROLE_REQUIRED');
    }
  }

  /** A caller never revokes a role of their own account. */
  assertNotSelfRevoke(actorUserId: string, targetUserId: string): void {
    if (actorUserId === targetUserId) {
      throw new ForbiddenException('CANNOT_REVOKE_OWN_ROLE');
    }
  }

  /**
   * Call only inside the transaction that already holds `lockLastActiveAdmin`
   * and that will apply the revoke or status change.
   */
  async assertCanRemoveActiveAdminFromUser(
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const assignment = await tx.userRole.findFirst({
      where: {
        userId,
        revokedAt: null,
        role: { code: ADMIN_ROLE_CODE, isActive: true },
      },
      select: { id: true },
    });
    if (assignment === null) {
      return;
    }

    const activeAdmins = await tx.user.count({
      where: {
        status: ACTIVE_USER_STATUS,
        userRoles: {
          some: {
            revokedAt: null,
            role: { code: ADMIN_ROLE_CODE, isActive: true },
          },
        },
      },
    });
    if (activeAdmins <= 1) {
      throw new ConflictException('LAST_ACTIVE_ADMIN');
    }
  }
}

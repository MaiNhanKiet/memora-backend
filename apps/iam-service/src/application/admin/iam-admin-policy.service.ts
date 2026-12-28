import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { IAM_ERROR } from '@app/contracts';
import type { Prisma } from '../../../generated/prisma/client';
import { ROLE_CODE } from '../constants/iam-auth';
import { USER_STATUS } from '../constants/iam-status';

/** Role assignment policy (G02c). Messages are stable codes for the Gateway and the UI. */
@Injectable()
export class IamAdminPolicyService {
  /** CUSTOMER comes from registration; nobody assigns or revokes it by hand. */
  assertRoleIsManual(roleCode: string): void {
    if (roleCode === ROLE_CODE.CUSTOMER) {
      throw new ForbiddenException('CUSTOMER_ROLE_NOT_MANUAL');
    }
  }

  /** Only a caller who holds the ADMIN role may assign or revoke ADMIN. */
  assertCanManageRole(
    roleCode: string,
    actorRoleCodes: readonly string[],
  ): void {
    if (
      roleCode === ROLE_CODE.ADMIN &&
      !actorRoleCodes.includes(ROLE_CODE.ADMIN)
    ) {
      throw new ForbiddenException('ADMIN_ROLE_REQUIRED');
    }
  }

  /**
   * The admin routes that change an account never apply to the caller's own one, so nobody locks
   * themselves out or skips the check of the current password.
   */
  assertNotOwnAccount(actorUserId: string, targetUserId: string): void {
    if (actorUserId === targetUserId) {
      throw new ForbiddenException(IAM_ERROR.CANNOT_MANAGE_OWN_ACCOUNT);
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
    const activeAdmin = {
      status: USER_STATUS.ACTIVE,
      userRoles: { some: { role: { code: ROLE_CODE.ADMIN } } },
    } satisfies Prisma.UserWhereInput;
    const removesActiveAdmin = await tx.user.count({
      where: { id: userId, ...activeAdmin },
    });
    if (removesActiveAdmin === 0) {
      return;
    }

    const activeAdmins = await tx.user.count({ where: activeAdmin });
    if (activeAdmins <= 1) {
      throw new ConflictException('LAST_ACTIVE_ADMIN');
    }
  }
}

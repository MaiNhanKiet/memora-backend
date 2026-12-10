import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { User } from '../../../generated/prisma/client';
import { CustomerIdentityRepository } from '../../repositories/customer-identity.repository';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import { SecurityAuditService } from '../auth/security-audit.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { ROLE_CODE } from '../constants/iam-auth';

/**
 * Plan `iam-primary-customer-identity` (decision C), changed by plan
 * `iam-guest-order-sync` (10/12/2026): every session issued to a CUSTOMER without
 * a primary customer identity creates one, so ordering, quotes and Memory have an
 * owner identity right after sign-in. A self-registered account whose email already
 * has a verified guest identity is not linked automatically any more and gets no new
 * primary: it stays "pending guest order sync" until the customer syncs
 * (`GuestOrderSyncService`). Admin-created accounts always get a new primary (D3).
 * Refresh-token rotation does not pass through here (D6).
 */
@Injectable()
export class PrimaryIdentityService {
  private readonly logger = new Logger(PrimaryIdentityService.name);

  constructor(
    private readonly identities: CustomerIdentityRepository,
    private readonly authorization: AuthorizationService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  /** Never throws: a provisioning failure must not block sign-in (D5). */
  async ensureForSession(user: User): Promise<void> {
    try {
      await this.provision(user);
    } catch (error) {
      // Error name only: messages may carry the email or identity id.
      this.logger.error(
        `Primary identity provisioning failed: ${errorName(error)}`,
      );
    }
  }

  private async provision(user: User): Promise<void> {
    if ((await this.identities.findPrimaryByUserId(user.id)) !== null) {
      return;
    }
    if (!(await this.authorization.hasAnyRole(user.id, [ROLE_CODE.CUSTOMER]))) {
      return;
    }
    if (user.emailVerifiedAt === null) {
      this.logger.warn(
        'Primary identity skipped: account email is not verified',
      );
      return;
    }

    const result = await this.identities.ensurePrimaryForAccount({
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      emailVerifiedAt: user.emailVerifiedAt,
      // D3: Admin-created accounts never wait for a guest identity found by email.
      deferToGuestSync: user.createdByUserId === null,
      newIdentityId: randomUUID(),
    });

    // After commit (plan platform-audit B4); an existing primary and a pending
    // guest order sync record nothing (no change was made).
    if (result.kind === 'created') {
      this.securityAudit.record({
        userId: user.id,
        action: SECURITY_AUDIT_ACTION.PRIMARY_IDENTITY_CREATED,
        metadata: { customerIdentityId: result.identity.id },
      });
    }
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

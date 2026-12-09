import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { User } from '../../../generated/prisma/client';
import { CustomerIdentityRepository } from '../../repositories/customer-identity.repository';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import { SecurityAuditService } from '../auth/security-audit.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { ROLE_CODE } from '../constants/iam-auth';
import { GuestAccessService } from './guest-access.service';

/**
 * Plan `iam-primary-customer-identity` (decision C): every session issued to a
 * CUSTOMER without a primary customer identity first attaches or creates one,
 * so ordering, quotes and Memory have an owner identity right after sign-in.
 * Refresh-token rotation does not pass through here (D6).
 */
@Injectable()
export class PrimaryIdentityService {
  private readonly logger = new Logger(PrimaryIdentityService.name);

  constructor(
    private readonly identities: CustomerIdentityRepository,
    private readonly authorization: AuthorizationService,
    private readonly guestAccess: GuestAccessService,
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
      // D3: Admin-created accounts never claim a guest identity by email.
      allowGuestLink: user.createdByUserId === null,
      newIdentityId: randomUUID(),
      audit: (tx, outcome) =>
        this.securityAudit
          .record(
            outcome.kind === 'linked'
              ? {
                  userId: user.id,
                  action: SECURITY_AUDIT_ACTION.GUEST_IDENTITY_LINKED,
                  metadata: {
                    customerIdentityId: outcome.identity.id,
                    source: 'account_session',
                  },
                }
              : {
                  userId: user.id,
                  action: SECURITY_AUDIT_ACTION.PRIMARY_IDENTITY_CREATED,
                  metadata: { customerIdentityId: outcome.identity.id },
                },
            tx,
          )
          .then(() => undefined),
    });

    if (result.kind === 'linked') {
      await this.guestAccess
        .revokeAccessForIdentity(result.identity.id)
        .catch(() => {
          // Validation also rejects linked identities, so a missed cleanup is not exploitable.
          this.logger.error('Guest access token revocation failed');
        });
    }
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

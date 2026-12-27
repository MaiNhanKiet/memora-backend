import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { IAM_ERROR } from '@app/contracts';
import type { User } from '../../../generated/prisma/client';
import {
  IAM_UNIQUE,
  violatedUniqueConstraint,
} from '../../persistence/prisma/unique-violation';
import {
  GuestMergeRepository,
  type GuestDataSummary,
} from '../../repositories/guest-merge.repository';
import { UserRepository } from '../../repositories/user.repository';
import { PhoneProofService } from '../auth/phone-proof.service';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import { SecurityAuditService } from '../auth/security-audit.service';
import { ROLE_CODE } from '../constants/iam-auth';
import { ACCOUNT_TYPE, isActiveUserStatus } from '../constants/iam-status';
import { GuestAccessService } from './guest-access.service';
import { toPublicUser, type PublicUser } from './users.mapper';

export type PhoneVerificationResult =
  | {
      status: 'VERIFIED';
      phone: string;
      mergedGuestData: boolean;
      user: PublicUser;
    }
  | { status: 'CONSENT_REQUIRED'; phone: string; guestData: GuestDataSummary };

/** The owner of a phone can change between the read and the write; read it again this often. */
const MAX_ATTEMPTS = 3;

@Injectable()
export class PhoneVerificationService {
  constructor(
    private readonly users: UserRepository,
    private readonly merges: GuestMergeRepository,
    private readonly phoneProofs: PhoneProofService,
    private readonly guestAccess: GuestAccessService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  /** `account` is the verified principal: an ACTIVE account and its current role codes. */
  verifyMyPhone(input: {
    account: { id: string; roleCodes: readonly string[] };
    firebaseIdToken: string;
    mergeGuestData: boolean;
  }): Promise<PhoneVerificationResult> {
    return this.phoneProofs.withProof(input.firebaseIdToken, async (phone) => {
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        const result = await this.apply(phone, input);
        if (result !== null) {
          return { spent: result.status === 'VERIFIED', result };
        }
      }
      throw new ConflictException(IAM_ERROR.PHONE_IN_USE);
    });
  }

  /** Null when the phone changed hands meanwhile and the rules must be applied again. */
  private async apply(
    phone: string,
    input: {
      account: { id: string; roleCodes: readonly string[] };
      mergeGuestData: boolean;
    },
  ): Promise<PhoneVerificationResult | null> {
    const { account } = input;
    const owner = await this.users.findByVerifiedPhone(phone);
    if (owner === null) {
      return this.setPhone(account.id, phone);
    }
    if (owner.id === account.id) {
      return verified(phone, owner, false);
    }
    if (owner.accountType !== ACCOUNT_TYPE.GUEST) {
      throw new ConflictException(IAM_ERROR.PHONE_IN_USE);
    }
    if (!isActiveUserStatus(owner.status)) {
      throw new ForbiddenException(IAM_ERROR.GUEST_PROFILE_LOCKED);
    }
    if (!account.roleCodes.includes(ROLE_CODE.CUSTOMER)) {
      throw new ConflictException(IAM_ERROR.CUSTOMER_ACCOUNT_REQUIRED);
    }
    if (!input.mergeGuestData) {
      return {
        status: 'CONSENT_REQUIRED',
        phone,
        guestData: await this.merges.summarizeGuestData(owner.id),
      };
    }
    return this.mergeGuest(owner.id, account.id, phone);
  }

  private async setPhone(
    userId: string,
    phone: string,
  ): Promise<PhoneVerificationResult | null> {
    try {
      const user = await this.users.updateById(userId, {
        phone,
        phoneVerifiedAt: new Date(),
      });
      this.securityAudit.record({
        userId,
        action: SECURITY_AUDIT_ACTION.PHONE_VERIFIED,
      });
      return verified(phone, user, false);
    } catch (error) {
      if (violatedUniqueConstraint(error) === IAM_UNIQUE.VERIFIED_PHONE) {
        return null;
      }
      throw error;
    }
  }

  private async mergeGuest(
    guestUserId: string,
    accountUserId: string,
    phone: string,
  ): Promise<PhoneVerificationResult | null> {
    const merged = await this.merges.merge({
      guestUserId,
      accountUserId,
      phone,
    });
    if (merged === null) {
      return null;
    }
    // After commit: counts only, never what was moved.
    this.securityAudit.record({
      userId: accountUserId,
      action: SECURITY_AUDIT_ACTION.GUEST_PROFILE_MERGED,
      metadata: Object.fromEntries(
        Object.entries(merged.counts).map(([key, count]) => [
          key,
          String(count),
        ]),
      ),
    });
    await this.guestAccess.revokeAccessForGuest(guestUserId);
    return verified(phone, merged.user, true);
  }
}

function verified(
  phone: string,
  user: User,
  mergedGuestData: boolean,
): PhoneVerificationResult {
  return {
    status: 'VERIFIED',
    phone,
    mergedGuestData,
    user: toPublicUser(user),
  };
}

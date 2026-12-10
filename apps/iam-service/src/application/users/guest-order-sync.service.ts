import { ConflictException, Injectable, Logger } from '@nestjs/common';
import {
  GUEST_ORDER_SYNC_ERROR,
  GUEST_ORDER_SYNC_STATUS,
  type GetMyGuestOrderSyncResponse,
} from '@app/contracts';
import type { CustomerIdentity } from '../../../generated/prisma/client';
import { RedisGuestOrderSyncStore } from '../../persistence/redis/guest-order-sync.store';
import { CustomerIdentityRepository } from '../../repositories/customer-identity.repository';
import {
  AuthenticationService,
  type AccessPrincipal,
} from '../auth/authentication.service';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import { SecurityAuditService } from '../auth/security-audit.service';
import { ROLE_CODE } from '../constants/iam-auth';
import { GuestAccessService } from './guest-access.service';
import type { LinkedGuestIdentity } from './guest-identity.service';

/** The parts of a verified principal the pending check reads. */
export type GuestOrderSyncPrincipal = Pick<AccessPrincipal, 'user'> & {
  readonly authorization: Pick<AccessPrincipal['authorization'], 'roleCodes'>;
};

/**
 * Plan `iam-guest-order-sync` (option A, decisions 5.1-5.4). A self-registered,
 * email-verified CUSTOMER without a primary identity whose email has an ACTIVE,
 * verified, unlinked guest identity is "pending": sign-in no longer links that
 * guest identity (`PrimaryIdentityService`), the customer links it here with
 * explicit consent and no OTP. The state is derived, never stored: no primary +
 * a linkable guest identity for the account email. The guest identity is always
 * resolved from the verified access credential, never from client input.
 */
@Injectable()
export class GuestOrderSyncService {
  private readonly logger = new Logger(GuestOrderSyncService.name);

  constructor(
    private readonly authentication: AuthenticationService,
    private readonly identities: CustomerIdentityRepository,
    private readonly guestAccess: GuestAccessService,
    private readonly securityAudit: SecurityAuditService,
    private readonly replays: RedisGuestOrderSyncStore,
  ) {}

  /**
   * The guest identity a principal that has NO primary identity may sync, or
   * null. Callers check the primary first (ValidateAccessToken already has it).
   * Admin-created accounts (D3), unverified accounts and non-customers never
   * have one; only then is the database read.
   */
  async findSyncableGuest(
    principal: GuestOrderSyncPrincipal,
  ): Promise<CustomerIdentity | null> {
    const user = principal.user;
    if (
      user.createdByUserId !== null ||
      user.emailVerifiedAt === null ||
      !principal.authorization.roleCodes.includes(ROLE_CODE.CUSTOMER)
    ) {
      return null;
    }
    return this.identities.findEarliestLinkableGuestByEmail(user.email);
  }

  async getMyState(
    accessCredential: string,
  ): Promise<GetMyGuestOrderSyncResponse> {
    const principal =
      await this.authentication.verifyAccessToken(accessCredential);
    const guest = await this.findPendingGuest(principal);
    return guest === null
      ? { status: GUEST_ORDER_SYNC_STATUS.NONE }
      : {
          status: GUEST_ORDER_SYNC_STATUS.PENDING,
          guestCustomerIdentityId: guest.id,
        };
  }

  /**
   * Links the pending guest identity as the caller's primary (same rules as D1:
   * locked, same email, verified, ACTIVE, unlinked), revokes its guest access
   * tokens and records `guest_identity_linked` with source `guest_order_sync`.
   * A replay of a successful `requestId`, or a concurrent request that lost the
   * race to the same link, answers the linked identity. Otherwise 409
   * GUEST_ORDER_SYNC_NOT_PENDING when nothing is pending.
   */
  async syncMyGuestOrders(
    accessCredential: string,
    requestId: string,
  ): Promise<LinkedGuestIdentity> {
    const principal =
      await this.authentication.verifyAccessToken(accessCredential);
    const userId = principal.user.id;
    const guest = await this.findPendingGuest(principal);
    if (guest === null) {
      return this.replayOrConflict(userId, requestId);
    }

    const result = await this.identities.linkPendingGuestAsPrimary({
      userId,
      email: principal.user.email,
    });
    if (result.kind === 'existing') {
      // A concurrent sync of the same guest identity already committed.
      if (result.identity.id === guest.id) {
        return toLinked(result.identity, userId);
      }
      throw notPending();
    }
    if (result.kind === 'none') {
      throw notPending();
    }

    const linked = result.identity;
    // After commit (plan platform-audit B4), same event as D1 with its own source.
    this.securityAudit.record({
      userId,
      action: SECURITY_AUDIT_ACTION.GUEST_IDENTITY_LINKED,
      metadata: { customerIdentityId: linked.id, source: 'guest_order_sync' },
    });
    await this.replays.remember(userId, requestId, linked.id).catch(() => {
      // Only a replay of this requestId is affected: it answers 409 instead of 200.
      this.logger.error('Guest order sync replay record failed');
    });
    await this.guestAccess.revokeAccessForIdentity(linked.id).catch(() => {
      // Validation also rejects linked identities, so a missed cleanup is not exploitable.
      this.logger.error('Guest access token revocation failed');
    });
    return toLinked(linked, userId);
  }

  private async findPendingGuest(
    principal: GuestOrderSyncPrincipal,
  ): Promise<CustomerIdentity | null> {
    if (
      (await this.identities.findPrimaryByUserId(principal.user.id)) !== null
    ) {
      return null;
    }
    return this.findSyncableGuest(principal);
  }

  private async replayOrConflict(
    userId: string,
    requestId: string,
  ): Promise<LinkedGuestIdentity> {
    const remembered = await this.replays
      .recall(userId, requestId)
      .catch(() => null);
    if (remembered !== null) {
      const primary = await this.identities.findPrimaryByUserId(userId);
      if (primary !== null && primary.id === remembered) {
        return toLinked(primary, userId);
      }
    }
    throw notPending();
  }
}

function notPending(): ConflictException {
  return new ConflictException(GUEST_ORDER_SYNC_ERROR.NOT_PENDING);
}

function toLinked(
  identity: CustomerIdentity,
  userId: string,
): LinkedGuestIdentity {
  if (
    identity.accountLinkedAt === null ||
    identity.isPrimaryForUser !== true ||
    identity.userId !== userId
  ) {
    throw notPending();
  }
  return {
    customerIdentityId: identity.id,
    userId,
    isPrimaryForUser: true,
    accountLinkedAt: identity.accountLinkedAt.toISOString(),
  };
}

import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GUEST_VERIFICATION_OUTCOME,
  IAM_ERROR,
  type ConfirmGuestIdentityVerificationResponse,
} from '@app/contracts';
import { UserRepository } from '../../repositories/user.repository';
import { normalizeEmail, normalizeFullName } from '../auth/identity-input';
import { PhoneProofService } from '../auth/phone-proof.service';
import { ACCOUNT_TYPE, isActiveUserStatus } from '../constants/iam-status';
import { GuestAccessService } from './guest-access.service';

const DEFAULT_GUEST_NAME = 'Khách hàng';

@Injectable()
export class GuestIdentityService {
  constructor(
    private readonly users: UserRepository,
    private readonly phoneProofs: PhoneProofService,
    private readonly guestAccess: GuestAccessService,
  ) {}

  /**
   * Finds or creates the GUEST user of a proven phone. When the phone belongs to an account,
   * the answer only says so: no user id and no access token.
   */
  async confirmVerification(input: {
    firebaseIdToken: string;
    fullName?: string;
    guestSessionToken?: string;
    clientIp: string;
  }): Promise<ConfirmGuestIdentityVerificationResponse> {
    const fullName =
      input.fullName === undefined
        ? DEFAULT_GUEST_NAME
        : normalizeFullName(input.fullName);
    if (input.guestSessionToken !== undefined) {
      await this.guestAccess.validateSession(input.guestSessionToken);
    }

    return this.phoneProofs.withProof(input.firebaseIdToken, async (phone) => {
      const user = await this.users.findOrCreateByVerifiedPhone(
        phone,
        fullName,
      );
      if (user.accountType !== ACCOUNT_TYPE.GUEST) {
        return {
          spent: true,
          result: await this.accountExists(phone, input),
        };
      }
      if (!isActiveUserStatus(user.status)) {
        throw new ForbiddenException(IAM_ERROR.GUEST_PROFILE_LOCKED);
      }
      const access = await this.guestAccess.issueAccessToken(
        user.id,
        input.guestSessionToken,
      );
      return {
        spent: true,
        result: {
          outcome: GUEST_VERIFICATION_OUTCOME.GUEST_VERIFIED,
          phone,
          userId: user.id,
          ...access,
        },
      };
    });
  }

  /**
   * A guest has no account to read notices in, so an order needs an address (ORD-18). It proves
   * nothing: no login, no merge and no access depend on it. A verified one stays.
   */
  async setEmail(guestUserId: string, email: string): Promise<string> {
    const normalized = normalizeEmail(email);
    const saved = await this.users.setUnverifiedGuestEmail(
      guestUserId,
      normalized,
    );
    if (saved) return normalized;
    const guest = await this.users.findById(guestUserId);
    if (!guest?.email || guest.accountType !== ACCOUNT_TYPE.GUEST) {
      throw new NotFoundException('Guest not found');
    }
    return guest.email;
  }

  /** The person can still shop as an anonymous guest, so they need a guest session. */
  private async accountExists(
    phone: string,
    input: { guestSessionToken?: string; clientIp: string },
  ): Promise<ConfirmGuestIdentityVerificationResponse> {
    const session =
      input.guestSessionToken === undefined
        ? await this.guestAccess.createSession(input.clientIp)
        : undefined;
    return {
      outcome: GUEST_VERIFICATION_OUTCOME.ACCOUNT_EXISTS,
      phone,
      userId: '',
      guestAccessToken: '',
      guestAccessExpiresInSeconds: 0,
      ...(session === undefined
        ? {}
        : {
            guestSessionToken: session.guestSessionToken,
            guestSessionExpiresAt: session.expiresAt,
          }),
    };
  }
}

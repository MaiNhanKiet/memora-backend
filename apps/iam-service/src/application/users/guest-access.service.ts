import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { GUEST_ACCESS_SCOPE, type GuestAccessScope } from '@app/contracts';
import {
  GUEST_ACCESS_TTL_SECONDS,
  GUEST_SESSION_ABSOLUTE_TTL_SECONDS,
  GUEST_SESSION_RATE_MAX,
  GUEST_SESSION_RATE_WINDOW_SECONDS,
  GUEST_SESSION_SLIDING_TTL_SECONDS,
  RedisGuestAccessStore,
} from '../../persistence/redis/guest-access.store';
import { UserRepository } from '../../repositories/user.repository';
import { ACCOUNT_TYPE, isActiveUserStatus } from '../constants/iam-status';

const SESSION_TOKEN_PATTERN = /^gs_[A-Za-z0-9_-]{43}$/;
const ACCESS_TOKEN_PATTERN = /^ga_[A-Za-z0-9_-]{43}$/;
const INVALID_GUEST_CREDENTIAL = 'Invalid guest credential';

export type GuestSessionIssued = {
  guestSessionToken: string;
  expiresAt: string;
};

export type GuestSessionValidated = {
  guestSessionId: string;
  expiresAt: string;
};

export type GuestAccessIssued = {
  guestAccessToken: string;
  guestAccessExpiresInSeconds: number;
};

export type GuestAccessValidated = {
  /** `users.id` of the GUEST user. */
  guestUserId: string;
  expiresAt: string;
  checkoutGuestSessionId?: string;
  scope: GuestAccessScope;
};

@Injectable()
export class GuestAccessService {
  private readonly logger = new Logger(GuestAccessService.name);

  constructor(
    private readonly store: RedisGuestAccessStore,
    private readonly users: UserRepository,
  ) {}

  async createSession(clientIp: string): Promise<GuestSessionIssued> {
    const ipHash = sha256(clientIp.trim() === '' ? 'unknown' : clientIp.trim());
    const count = await this.store.incrementSessionRate(
      ipHash,
      GUEST_SESSION_RATE_WINDOW_SECONDS,
    );
    if (count > GUEST_SESSION_RATE_MAX) {
      throw new HttpException(
        'Please try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const now = Date.now();
    const token = `gs_${randomBytes(32).toString('base64url')}`;
    await this.store.saveSession(
      sha256(token),
      {
        guestSessionId: randomUUID(),
        createdAtMs: now,
        absoluteExpiresAtMs: now + GUEST_SESSION_ABSOLUTE_TTL_SECONDS * 1000,
      },
      GUEST_SESSION_SLIDING_TTL_SECONDS,
    );
    return {
      guestSessionToken: token,
      expiresAt: new Date(
        now + GUEST_SESSION_SLIDING_TTL_SECONDS * 1000,
      ).toISOString(),
    };
  }

  async validateSession(token: string): Promise<GuestSessionValidated> {
    if (!SESSION_TOKEN_PATTERN.test(token)) {
      throw invalidCredential();
    }
    const now = Date.now();
    const session = await this.store.touchSession(
      sha256(token),
      now,
      GUEST_SESSION_SLIDING_TTL_SECONDS,
    );
    if (session === null) {
      throw invalidCredential();
    }
    const expiresAtMs = Math.min(
      now + GUEST_SESSION_SLIDING_TTL_SECONDS * 1000,
      session.absoluteExpiresAtMs,
    );
    return {
      guestSessionId: session.guestSessionId,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  async revokeSession(token: string): Promise<{ revoked: boolean }> {
    if (!SESSION_TOKEN_PATTERN.test(token)) {
      throw invalidCredential();
    }
    return { revoked: await this.store.deleteSession(sha256(token)) };
  }

  async issueAccessToken(
    guestUserId: string,
    guestSessionToken?: string,
    scope: GuestAccessScope = GUEST_ACCESS_SCOPE.ORDERS,
  ): Promise<GuestAccessIssued> {
    const token = `ga_${randomBytes(32).toString('base64url')}`;
    await this.store.saveAccess(
      sha256(token),
      {
        guestUserId,
        scope,
        expiresAtMs: Date.now() + GUEST_ACCESS_TTL_SECONDS * 1000,
        ...(guestSessionToken === undefined
          ? {}
          : { checkoutSessionHash: sha256(guestSessionToken) }),
      },
      GUEST_ACCESS_TTL_SECONDS,
    );
    return {
      guestAccessToken: token,
      guestAccessExpiresInSeconds: GUEST_ACCESS_TTL_SECONDS,
    };
  }

  /**
   * Reads the user on every call: a guest who was locked, upgraded to an account or merged
   * loses the token at once.
   */
  async validateAccessToken(token: string): Promise<GuestAccessValidated> {
    if (!ACCESS_TOKEN_PATTERN.test(token)) {
      throw invalidCredential();
    }
    const record = await this.store.getAccess(sha256(token));
    if (record === null || record.expiresAtMs <= Date.now()) {
      throw invalidCredential();
    }
    const guest = await this.users.findById(record.guestUserId);
    if (
      guest === null ||
      guest.accountType !== ACCOUNT_TYPE.GUEST ||
      !isActiveUserStatus(guest.status)
    ) {
      throw invalidCredential();
    }
    const checkoutSession = record.checkoutSessionHash
      ? await this.store.findActiveSession(
          record.checkoutSessionHash,
          Date.now(),
        )
      : null;
    return {
      guestUserId: guest.id,
      expiresAt: new Date(record.expiresAtMs).toISOString(),
      scope: record.scope,
      ...(checkoutSession
        ? { checkoutGuestSessionId: checkoutSession.guestSessionId }
        : {}),
    };
  }

  /** Redis cleanup only: `validateAccessToken` already refuses these tokens. */
  async revokeAccessForGuest(guestUserId: string): Promise<void> {
    try {
      await this.store.deleteAccessForGuest(guestUserId);
    } catch {
      this.logger.error('Guest access token cleanup failed');
    }
  }
}

function invalidCredential(): UnauthorizedException {
  return new UnauthorizedException(INVALID_GUEST_CREDENTIAL);
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { User } from '../../../generated/prisma/client';
import { UserRepository } from '../../repositories/user.repository';
import {
  AuthorizationService,
  type EffectiveAuthorization,
} from '../authorization/authorization.service';
import { canHoldSession } from '../constants/iam-status';
import { toPublicUser, type PublicUser } from '../users/users.mapper';
import { UsersService } from '../users/users.service';
import {
  AccessTokenService,
  type AccessTokenClaims,
} from './access-token.service';
import { assertPasswordLength, normalizeEmail } from './identity-input';
import { PasswordHasher } from './password-hasher';
import {
  RefreshTokenService,
  type IssuedRefreshSession,
} from './refresh-token.service';
import { SECURITY_AUDIT_ACTION } from './security-audit';
import { SecurityAuditService } from './security-audit.service';

const INVALID_CREDENTIALS = 'Invalid credentials';

export type LoginInput = {
  email: string;
  password: string;
};

export type AuthSession = {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  refreshExpiresInSeconds: number;
};

export type AccessPrincipal = {
  user: PublicUser;
  authorization: EffectiveAuthorization;
  claims: AccessTokenClaims;
};

@Injectable()
export class AuthenticationService {
  constructor(
    private readonly users: UsersService,
    private readonly userRepository: UserRepository,
    private readonly authorization: AuthorizationService,
    private readonly passwords: PasswordHasher,
    private readonly accessTokens: AccessTokenService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  async login(input: LoginInput): Promise<AuthSession> {
    const email = normalizeEmail(input.email);
    assertPasswordLength(input.password);

    // Only a proven email identifies an account, so an unverified one never signs in.
    const user = await this.userRepository.findByVerifiedEmail(email);
    if (user === null || user.passwordHash === null) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    const matches = await this.passwords.verify(
      user.passwordHash,
      input.password,
    );
    if (!matches || !canHoldSession(user)) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const updated = await this.userRepository.updateById(user.id, {
      lastLoginAt: new Date(),
    });
    this.securityAudit.record({
      userId: updated.id,
      action: SECURITY_AUDIT_ACTION.LOGIN,
      metadata: { method: 'local' },
    });

    return this.startSession(updated);
  }

  async refresh(refreshToken: string): Promise<AuthSession> {
    const rotated = await this.refreshTokens.rotate(refreshToken);
    const user = await this.users.findById(rotated.userId);
    if (user === null || !canHoldSession(user)) {
      await this.refreshTokens.logoutAll(rotated.userId);
      throw new UnauthorizedException('Invalid refresh token');
    }

    return this.toAuthSession(user, rotated);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.refreshTokens.logout(refreshToken);
  }

  async logoutAll(userId: string): Promise<void> {
    await this.refreshTokens.logoutAll(userId);
  }

  /**
   * Reads the user and the session on every call, so a lock, a sign-out or a new password takes
   * effect on the next request, not when the token expires.
   */
  async verifyAccessToken(token: string): Promise<AccessPrincipal> {
    const claims = this.accessTokens.verify(token);
    const [user, sessionActive] = await Promise.all([
      this.users.findById(claims.sub),
      this.refreshTokens.isSessionActive(claims.sid, claims.sub),
    ]);
    if (user === null || !canHoldSession(user) || !sessionActive) {
      throw new UnauthorizedException('Unauthenticated');
    }

    const authorization = await this.authorization.getEffectiveAuthorization(
      user.id,
    );

    return {
      user,
      authorization,
      claims,
    };
  }

  /** Issues a login session (refresh session in Redis plus access JWT). */
  async startSession(user: User): Promise<AuthSession> {
    const refresh = await this.refreshTokens.createSession(user.id);
    return this.toAuthSession(toPublicUser(user), refresh);
  }

  private toAuthSession(
    user: PublicUser,
    refresh: IssuedRefreshSession,
  ): AuthSession {
    const signed = this.accessTokens.sign(user.id, refresh.sessionId);
    return {
      user,
      accessToken: signed.token,
      refreshToken: refresh.refreshToken,
      tokenType: 'Bearer',
      expiresInSeconds: signed.expiresInSeconds,
      refreshExpiresInSeconds: refresh.refreshExpiresInSeconds,
    };
  }
}

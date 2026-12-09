import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import {
  GOOGLE_MOBILE_ATTEMPT_TTL_SECONDS,
  RedisGoogleMobileLoginStore,
} from '../../persistence/redis/google-mobile-login.store';
import { UserRepository } from '../../repositories/user.repository';
import { isActiveUserStatus } from '../constants/iam-status';
import type { AuthSession } from './authentication.service';
import { GoogleAuthService } from './google-auth.service';

/** One uniform message for every failed exchange; never says which check failed. */
export const MOBILE_LOGIN_INVALID_MESSAGE = 'Mobile login is invalid';

const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43,128}$/;
/** scheme://rest without spaces; the Gateway allowlist decides which targets are accepted. */
const REDIRECT_URI_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[^\s?#]*$/i;
const REDIRECT_URI_MAX_LENGTH = 512;

@Injectable()
export class GoogleMobileLoginService {
  constructor(
    private readonly store: RedisGoogleMobileLoginStore,
    private readonly googleAuth: GoogleAuthService,
    private readonly users: UserRepository,
  ) {}

  async startAttempt(
    codeChallenge: string,
    redirectUri?: string,
  ): Promise<{ attemptId: string; expiresInSeconds: number }> {
    if (!CHALLENGE_PATTERN.test(codeChallenge)) {
      throw new BadRequestException('Invalid code challenge');
    }
    if (
      redirectUri !== undefined &&
      (redirectUri.length > REDIRECT_URI_MAX_LENGTH ||
        !REDIRECT_URI_PATTERN.test(redirectUri))
    ) {
      throw new BadRequestException('Invalid redirect URI');
    }
    const attemptId = randomBytes(24).toString('base64url');
    await this.store.saveAttempt(attemptId, {
      challenge: codeChallenge,
      ...(redirectUri === undefined ? {} : { redirectUri }),
    });
    return { attemptId, expiresInSeconds: GOOGLE_MOBILE_ATTEMPT_TTL_SECONDS };
  }

  /**
   * `live` while the attempt exists, has not expired and has no code yet. The redirect target is
   * returned whenever the attempt still exists, so a failed callback can reach the app.
   */
  async inspectAttempt(
    attemptId: string,
  ): Promise<{ live: boolean; redirectUri?: string }> {
    const attempt = await this.store.readAttempt(attemptId);
    if (attempt === null) {
      return { live: false };
    }
    return {
      live: attempt.status === 'PENDING',
      ...(attempt.redirectUri === undefined
        ? {}
        : { redirectUri: attempt.redirectUri }),
    };
  }

  /**
   * Runs the Web account rules on the verified Google identity and, only if
   * they pass, stores a single-use code. No session is issued here.
   */
  async completeLogin(
    attemptId: string,
    idToken: string,
  ): Promise<{ code: string; redirectUri?: string }> {
    const attempt = await this.store.readAttempt(attemptId);
    if (attempt === null || attempt.status !== 'PENDING') {
      throw new UnauthorizedException('Google sign-in state is invalid');
    }
    const user = await this.googleAuth.resolveGoogleUser(idToken);
    const code = randomBytes(32).toString('base64url');
    await this.store.saveCode(code, {
      attemptId,
      userId: user.id,
      createdAtMs: Date.now(),
    });
    await this.store.markCodeIssued(attemptId, attempt);
    return {
      code,
      ...(attempt.redirectUri === undefined
        ? {}
        : { redirectUri: attempt.redirectUri }),
    };
  }

  async exchange(
    attemptId: string,
    code: string,
    codeVerifier: string,
  ): Promise<AuthSession> {
    // GETDEL: replayed or concurrent exchanges cannot both obtain the code.
    const saved = await this.store.consumeCode(code);
    if (saved === null || !sameText(saved.attemptId, attemptId)) {
      throw invalid();
    }
    const attempt = await this.store.readAttempt(attemptId);
    if (attempt === null) {
      throw invalid();
    }
    const computed = createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');
    if (!sameText(computed, attempt.challenge)) {
      throw invalid();
    }
    await this.store.deleteAttempt(attemptId);

    const user = await this.users.findById(saved.userId);
    if (user === null || !isActiveUserStatus(user.status)) {
      throw invalid();
    }
    // Code and PKCE verifier matched; a staff role may have been granted since the callback.
    await this.googleAuth.assertGoogleSignInAllowed(user.id);
    return this.googleAuth.startSession(user);
  }
}

function invalid(): UnauthorizedException {
  return new UnauthorizedException(MOBILE_LOGIN_INVALID_MESSAGE);
}

function sameText(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

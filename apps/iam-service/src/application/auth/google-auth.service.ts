import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { User } from '../../../generated/prisma/client';
import { isUniqueViolation } from '../../persistence/prisma/unique-violation';
import {
  GOOGLE_LINK_OAUTH_STATE_TTL_MAX_SECONDS,
  RedisGoogleLinkIntentStore,
  type GoogleLinkOAuthState,
} from '../../persistence/redis/google-link-intent.store';
import { RoleRepository } from '../../repositories/role.repository';
import { UserRepository } from '../../repositories/user.repository';
import { ROLE_CODE } from '../constants/iam-auth';
import { ACCOUNT_TYPE, canHoldSession } from '../constants/iam-status';
import {
  AuthenticationService,
  type AuthSession,
} from './authentication.service';
import { EMAIL_SENDER, type EmailSender } from './email-sender';
import {
  GoogleIdTokenVerifier,
  type VerifiedGoogleIdentity,
} from './google-id-token.verifier';
import { normalizeEmail } from './identity-input';
import { PasswordHasher } from './password-hasher';
import { SECURITY_AUDIT_ACTION } from './security-audit';
import { SecurityAuditService } from './security-audit.service';

/** The Gateway maps this text to a redirect code (auth-failure-redirect.ts). */
const EMAIL_ALREADY_REGISTERED =
  'This email is already registered. Sign in with your existing account.';
const UNABLE_TO_SIGN_IN = 'Unable to sign in';
/** Decision C1: a user with any open non-CUSTOMER role signs in with password only. */
export const STAFF_GOOGLE_LOGIN_FORBIDDEN = 'STAFF_GOOGLE_LOGIN_FORBIDDEN';
export const STAFF_GOOGLE_LINK_FORBIDDEN = 'STAFF_GOOGLE_LINK_FORBIDDEN';

/** An account that can sign in with email and password. */
type PasswordAccount = User & { email: string; passwordHash: string };

@Injectable()
export class GoogleAuthService {
  private readonly logger = new Logger(GoogleAuthService.name);

  constructor(
    private readonly tokens: GoogleIdTokenVerifier,
    private readonly userRepository: UserRepository,
    private readonly roles: RoleRepository,
    private readonly authentication: AuthenticationService,
    private readonly passwords: PasswordHasher,
    @Inject(EMAIL_SENDER) private readonly emailSender: EmailSender,
    private readonly linkIntents: RedisGoogleLinkIntentStore,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  async authenticate(idToken: string): Promise<AuthSession> {
    return this.startSession(await this.resolveGoogleUser(idToken));
  }

  /**
   * Verifies the Google ID token and applies the same account rules as the
   * Web login (locked user, email clash, CUSTOMER-only registration) without
   * issuing a session. The match is on the Google subject; an account that has the same
   * email is never linked here.
   */
  async resolveGoogleUser(idToken: string): Promise<User> {
    const identity = await this.tokens.verify(idToken);
    const existing = await this.userRepository.findByGoogleSub(
      identity.googleSub,
    );
    if (existing !== null) {
      return this.signInExisting(existing);
    }
    return this.registerGoogleCustomer(identity);
  }

  /** Issues a normal login session. */
  startSession(user: User): Promise<AuthSession> {
    return this.authentication.startSession(user);
  }

  /** Staff sign in with password only; call only after the Google identity was verified. */
  async assertGoogleSignInAllowed(userId: string): Promise<void> {
    await this.assertNotStaff(userId, STAFF_GOOGLE_LOGIN_FORBIDDEN);
  }

  async startGoogleLink(userId: string, password: string): Promise<string> {
    const user = await this.requirePasswordAccount(userId);
    await this.assertCurrentPassword(user, password);
    await this.assertNotStaff(user.id, STAFF_GOOGLE_LINK_FORBIDDEN);
    const intentId = randomBytes(32).toString('base64url');
    await this.linkIntents.saveIntent(intentId, user.id);
    return intentId;
  }

  /** Binds the OAuth state/PKCE verifier to an intent that this user started. */
  async saveGoogleLinkOAuthState(
    userId: string,
    intentId: string,
    state: string,
    codeVerifier: string,
    ttlSeconds: number,
  ): Promise<void> {
    const owner = await this.linkIntents.readIntent(intentId);
    if (owner === null || owner !== userId) {
      throw new UnauthorizedException('Google sign-in state is invalid');
    }
    const ttl = Math.min(
      Math.max(Math.trunc(ttlSeconds), 1),
      GOOGLE_LINK_OAUTH_STATE_TTL_MAX_SECONDS,
    );
    await this.linkIntents.saveOAuthState(
      state,
      { intentId, codeVerifier },
      ttl,
    );
  }

  async consumeGoogleLinkOAuthState(
    state: string,
  ): Promise<GoogleLinkOAuthState> {
    const saved = await this.linkIntents.consumeOAuthState(state);
    if (saved === null) {
      throw new UnauthorizedException('Google sign-in state is invalid');
    }
    return saved;
  }

  async completeGoogleLink(
    intentId: string,
    idToken: string,
  ): Promise<
    | { confirmationRequired: false; user: User }
    | { confirmationRequired: true; confirmationId: string }
  > {
    const userId = await this.linkIntents.consumeIntent(intentId);
    if (userId === null) {
      throw new UnauthorizedException('Google sign-in state is invalid');
    }
    const user = await this.requirePasswordAccount(userId);
    const identity = await this.tokens.verify(idToken);
    // A staff role may have been granted after the link was started.
    await this.assertNotStaff(user.id, STAFF_GOOGLE_LINK_FORBIDDEN);
    await this.assertGoogleAvailable(user, identity);
    const emailDiffers =
      normalizeEmail(identity.email) !== normalizeEmail(user.email);
    if (emailDiffers) {
      const confirmationId = randomBytes(32).toString('base64url');
      await this.linkIntents.saveConfirmation(confirmationId, {
        userId: user.id,
        googleSub: identity.googleSub,
        googleEmail: normalizeEmail(identity.email),
      });
      return { confirmationRequired: true, confirmationId };
    }
    if (user.googleSub === identity.googleSub) {
      return { confirmationRequired: false, user };
    }
    return {
      confirmationRequired: false,
      user: await this.linkVerifiedGoogle(user, identity.googleSub, false),
    };
  }

  async confirmGoogleLink(
    userId: string,
    confirmationId: string,
  ): Promise<User> {
    const confirmation =
      await this.linkIntents.readConfirmation(confirmationId);
    if (confirmation === null || confirmation.userId !== userId) {
      throw new UnauthorizedException('Google sign-in state is invalid');
    }
    const user = await this.requirePasswordAccount(userId);
    await this.assertNotStaff(user.id, STAFF_GOOGLE_LINK_FORBIDDEN);
    const owner = await this.userRepository.findByGoogleSub(
      confirmation.googleSub,
    );
    if (owner !== null && owner.id !== user.id) {
      throw new ConflictException('This Google account is already linked');
    }
    const emailOwner = await this.userRepository.findByVerifiedEmail(
      confirmation.googleEmail,
    );
    if (emailOwner !== null && emailOwner.id !== user.id) {
      throw new ConflictException('This Google email is already registered');
    }
    if (user.googleSub === confirmation.googleSub) {
      await this.linkIntents.consumeConfirmation(confirmationId);
      return user;
    }
    if (user.googleSub !== null) {
      throw new ConflictException('This account is already linked to Google');
    }
    const linked = await this.linkVerifiedGoogle(
      user,
      confirmation.googleSub,
      true,
    );
    await this.linkIntents.consumeConfirmation(confirmationId);
    return linked;
  }

  async unlinkAccount(userId: string, password: string): Promise<User> {
    const user = await this.userRepository.findById(userId);
    if (user !== null && canHoldSession(user) && user.passwordHash === null) {
      throw new ConflictException('Cannot remove the last sign-in method');
    }
    if (user === null || !isPasswordAccount(user)) {
      throw new BadRequestException('Google linking is unavailable');
    }
    await this.assertCurrentPassword(user, password);
    if (user.googleSub === null) {
      return user;
    }

    const unlinked = await this.userRepository.updateById(user.id, {
      googleSub: null,
    });
    this.securityAudit.record({
      userId: user.id,
      action: SECURITY_AUDIT_ACTION.GOOGLE_ACCOUNT_UNLINKED,
    });
    await this.sendSecurityNotice(
      user.email,
      'Tài khoản Google đã được hủy liên kết',
      'Tài khoản Google vừa được hủy liên kết khỏi tài khoản MEMORA của bạn. Nếu bạn không thực hiện, hãy đổi mật khẩu ngay.',
      'Đã hủy liên kết',
    );
    return unlinked;
  }

  private async requirePasswordAccount(
    userId: string,
  ): Promise<PasswordAccount> {
    const user = await this.userRepository.findById(userId);
    if (user === null || !isPasswordAccount(user)) {
      throw new BadRequestException('Google linking is unavailable');
    }
    return user;
  }

  private async assertCurrentPassword(
    user: PasswordAccount,
    password: string,
  ): Promise<void> {
    const matches = await this.passwords.verify(user.passwordHash, password);
    if (!matches) {
      throw new UnauthorizedException('Current credential is incorrect');
    }
  }

  /** "Staff" = any role other than CUSTOMER, the same rule as the Admin `isStaff` filter. */
  private async assertNotStaff(userId: string, code: string): Promise<void> {
    if (await this.userRepository.hasStaffRole(userId)) {
      throw new ForbiddenException(code);
    }
  }

  private async assertGoogleAvailable(
    user: User,
    identity: VerifiedGoogleIdentity,
  ): Promise<void> {
    const owner = await this.userRepository.findByGoogleSub(identity.googleSub);
    if (owner !== null && owner.id !== user.id) {
      throw new ConflictException('This Google account is already linked');
    }
    const emailOwner = await this.userRepository.findByVerifiedEmail(
      normalizeEmail(identity.email),
    );
    if (emailOwner !== null && emailOwner.id !== user.id) {
      throw new ConflictException('This Google email is already registered');
    }
    if (user.googleSub !== null && user.googleSub !== identity.googleSub) {
      throw new ConflictException('This account is already linked to Google');
    }
  }

  private async linkVerifiedGoogle(
    user: PasswordAccount,
    googleSub: string,
    emailDiffers: boolean,
  ): Promise<User> {
    try {
      const linked = await this.userRepository.updateById(user.id, {
        googleSub,
      });
      this.securityAudit.record({
        userId: user.id,
        action: SECURITY_AUDIT_ACTION.GOOGLE_ACCOUNT_LINKED,
        // Key without "email": the filter drops e-mail keys.
        changes: { addressDiffers: emailDiffers },
      });
      await this.sendSecurityNotice(
        user.email,
        'Tài khoản Google đã được liên kết',
        'Tài khoản Google vừa được liên kết với tài khoản MEMORA của bạn. Nếu bạn không thực hiện, hãy đổi mật khẩu ngay.',
        'Đã liên kết',
      );
      return linked;
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      throw new ConflictException('This Google account is already linked');
    }
  }

  private async sendSecurityNotice(
    to: string,
    title: string,
    body: string,
    state: string,
  ): Promise<void> {
    try {
      await this.emailSender.send({
        to,
        template: 'security-notice',
        title,
        body,
        actionPath: '/account',
        facts: [
          { label: 'Tài khoản', value: 'Google' },
          { label: 'Trạng thái', value: state },
        ],
      });
    } catch (error) {
      this.logger.error(
        `Security notice failed: ${error instanceof Error ? error.name : 'Error'}`,
      );
    }
  }

  private async signInExisting(user: User): Promise<User> {
    if (!canHoldSession(user)) {
      throw new UnauthorizedException(UNABLE_TO_SIGN_IN);
    }
    await this.assertGoogleSignInAllowed(user.id);
    const updated = await this.userRepository.updateById(user.id, {
      lastLoginAt: new Date(),
    });
    this.securityAudit.record({
      userId: updated.id,
      action: SECURITY_AUDIT_ACTION.LOGIN,
      changes: { method: 'google' },
    });
    return updated;
  }

  private async registerGoogleCustomer(
    identity: VerifiedGoogleIdentity,
  ): Promise<User> {
    const email = normalizeEmail(identity.email);
    const owner = await this.userRepository.findByVerifiedEmail(email);
    if (owner !== null && owner.accountType !== ACCOUNT_TYPE.GUEST) {
      throw new ConflictException(EMAIL_ALREADY_REGISTERED);
    }

    const customerRole = await this.roles.findByCode(ROLE_CODE.CUSTOMER);
    if (customerRole === null) {
      this.logger.error(
        'IAM configuration error: system role CUSTOMER is missing; run the IAM seed',
      );
      throw new ServiceUnavailableException(
        'Customer registration is unavailable',
      );
    }

    try {
      const account = {
        email,
        fullName: identity.fullName,
        googleSub: identity.googleSub,
        lastLoginAt: new Date(),
      };
      // A guest who proved this address keeps their id and their claims, as in a plain registration.
      const created =
        owner === null
          ? await this.userRepository.createAccount(account, customerRole.id)
          : await this.userRepository.upgradeGuest(
              owner.id,
              account,
              customerRole.id,
            );
      if (created === null) {
        throw new UnauthorizedException(UNABLE_TO_SIGN_IN);
      }
      this.securityAudit.record({
        userId: created.id,
        action: SECURITY_AUDIT_ACTION.ROLE_ASSIGNED,
        changes: { role: [null, customerRole.code] },
      });
      this.securityAudit.record({
        userId: created.id,
        action: SECURITY_AUDIT_ACTION.LOGIN,
        changes: { method: 'google' },
      });
      return created;
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      const raced = await this.userRepository.findByGoogleSub(
        identity.googleSub,
      );
      if (raced !== null) {
        return this.signInExisting(raced);
      }
      throw new ConflictException(EMAIL_ALREADY_REGISTERED);
    }
  }
}

function isPasswordAccount(user: User): user is PasswordAccount {
  return (
    canHoldSession(user) && user.email !== null && user.passwordHash !== null
  );
}

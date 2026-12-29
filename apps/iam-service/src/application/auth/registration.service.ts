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
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { IAM_ERROR } from '@app/contracts';
import type { User } from '../../../generated/prisma/client';
import {
  IAM_UNIQUE,
  violatedUniqueConstraint,
} from '../../persistence/prisma/unique-violation';
import {
  RedisPendingRegistrationStore,
  type PendingRegistration,
} from '../../persistence/redis/pending-registration.store';
import { RedisPurposeTokenStore } from '../../persistence/redis/purpose-token.store';
import { RoleRepository } from '../../repositories/role.repository';
import { UserRepository } from '../../repositories/user.repository';
import { ROLE_CODE } from '../constants/iam-auth';
import { ACCOUNT_TYPE, isActiveUserStatus } from '../constants/iam-status';
import { GuestAccessService } from '../users/guest-access.service';
import {
  enforceEmailCodeLimits,
  readEmailCodeLimits,
  type EmailCodeLimits,
} from './email-code-limits';
import { EMAIL_SENDER, type EmailSender } from './email-sender';
import {
  assertValidPassword,
  normalizeEmail,
  normalizeFullName,
  normalizePhone,
} from './identity-input';
import { PasswordHasher } from './password-hasher';
import { SECURITY_AUDIT_ACTION } from './security-audit';
import { SecurityAuditService } from './security-audit.service';

/** The owner of an address can change between the read and the write; read it again this often. */
const MAX_ATTEMPTS = 3;
const REGISTRATION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type RegisterCustomerInput = {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  guestAccessToken?: string;
};

export type RegistrationChallenge = {
  registrationId: string;
  expiresInSeconds: number;
};

/**
 * Email registration. Nothing is written to PostgreSQL until the code is confirmed: the
 * registration waits in Redis under a random id only the person who typed the form holds, so
 * nobody else can replace the password that the owner of the inbox confirms.
 */
@Injectable()
export class RegistrationService {
  private readonly logger = new Logger(RegistrationService.name);
  private readonly pepper: string;
  private readonly ttlSeconds: number;
  private readonly sendLimits: EmailCodeLimits;

  constructor(
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
    private readonly passwords: PasswordHasher,
    private readonly pending: RedisPendingRegistrationStore,
    private readonly limits: RedisPurposeTokenStore,
    private readonly guestAccess: GuestAccessService,
    private readonly securityAudit: SecurityAuditService,
    @Inject(EMAIL_SENDER) private readonly emailSender: EmailSender,
    configService: ConfigService,
  ) {
    this.pepper = configService.getOrThrow<string>('iam.purposeTokenPepper');
    this.ttlSeconds = configService.getOrThrow<number>(
      'iam.emailVerificationTtlSeconds',
    );
    this.sendLimits = readEmailCodeLimits(configService);
  }

  async register(input: RegisterCustomerInput): Promise<RegistrationChallenge> {
    const fullName = normalizeFullName(input.fullName);
    const email = normalizeEmail(input.email);
    assertValidPassword(input.password);
    // A guest keeps the phone they proved; the typed one is ignored, not validated.
    const contact =
      input.guestAccessToken === undefined
        ? toUnverifiedPhone(input.phone)
        : { guestUserId: await this.requireGuest(input.guestAccessToken) };

    const guest = await this.findGuestByEmail(email);
    if (guest !== null && !isActiveUserStatus(guest.status)) {
      throw new ForbiddenException(IAM_ERROR.GUEST_PROFILE_LOCKED);
    }
    await this.customerRoleId();
    await enforceEmailCodeLimits(this.limits, this.sendLimits, email);

    const registrationId = randomBytes(32).toString('base64url');
    const idHash = hashRegistrationId(registrationId);
    const code = newCode();
    await this.pending.save(
      idHash,
      {
        email,
        fullName,
        passwordHash: await this.passwords.hash(input.password),
        ...contact,
      },
      this.hashCode(idHash, code),
      this.ttlSeconds,
    );
    try {
      await this.sendCode(email, code);
    } catch (error) {
      await this.pending.discard(idHash).catch(() => {
        this.logger.error('Pending registration cleanup failed');
      });
      throw error;
    }
    return { registrationId, expiresInSeconds: this.ttlSeconds };
  }

  async resend(registrationId: string): Promise<{ expiresInSeconds: number }> {
    const idHash = requireIdHash(registrationId);
    const email = await this.pending.findEmail(idHash);
    if (email === null) {
      throw codeInvalid();
    }
    await enforceEmailCodeLimits(this.limits, this.sendLimits, email);
    const code = newCode();
    const replaced = await this.pending.replaceCode(
      idHash,
      this.hashCode(idHash, code),
      this.ttlSeconds,
    );
    if (!replaced) {
      throw codeInvalid();
    }
    await this.sendCode(email, code);
    return { expiresInSeconds: this.ttlSeconds };
  }

  /** Creates the account, or upgrades the GUEST row, from a registration used exactly once. */
  async confirm(registrationId: string, code: string): Promise<User> {
    const idHash = requireIdHash(registrationId);
    // Read first: a missing role must not cost the person their registration.
    const roleId = await this.customerRoleId();
    const registration = await this.pending.consume(
      idHash,
      this.hashCode(idHash, code),
    );
    if (registration === null) {
      throw codeInvalid();
    }

    const { user, guestIds } = await this.persist(registration, roleId);
    this.securityAudit.record({
      userId: user.id,
      action: SECURITY_AUDIT_ACTION.ROLE_ASSIGNED,
      changes: { role: [null, ROLE_CODE.CUSTOMER] },
    });
    this.securityAudit.record({
      userId: user.id,
      action: SECURITY_AUDIT_ACTION.REGISTER,
      changes: {
        method: 'local',
        guestUpgraded: guestIds.length > 0,
      },
    });
    if (guestIds.length > 1) {
      this.securityAudit.record({
        userId: user.id,
        action: SECURITY_AUDIT_ACTION.GUEST_PROFILE_MERGED,
        changes: { method: 'registration' },
      });
    }
    for (const guestId of guestIds) {
      await this.guestAccess.revokeAccessForGuest(guestId);
    }
    return user;
  }

  /**
   * Creates the account, or upgrades a guest who proved something: the one of the guest access, the one
   * who has the address as a verified one, or both as one row.
   */
  private async persist(
    registration: PendingRegistration,
    roleId: string,
  ): Promise<{ user: User; guestIds: string[] }> {
    const { guestUserId, ...account } = registration;
    // The confirmation also signs the person in.
    const newAccount = { ...account, lastLoginAt: new Date() };
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const emailGuest = await this.findGuestByEmail(account.email);
      const guestIds = [
        ...new Set([guestUserId, emailGuest?.id].filter((id) => id != null)),
      ];
      try {
        const [upgradedId, absorbedId] = guestIds;
        const user =
          upgradedId === undefined
            ? await this.users.createAccount(newAccount, roleId)
            : await this.users.upgradeGuest(
                upgradedId,
                newAccount,
                roleId,
                absorbedId,
              );
        if (user === null) {
          throw new ConflictException(IAM_ERROR.GUEST_PROFILE_CHANGED);
        }
        return { user, guestIds };
      } catch (error) {
        // Somebody proved the address just now: a guest at the counter, or another registration.
        if (violatedUniqueConstraint(error) !== IAM_UNIQUE.VERIFIED_EMAIL) {
          throw error;
        }
      }
    }
    throw new ConflictException(IAM_ERROR.EMAIL_ALREADY_REGISTERED);
  }

  /** Null when nobody has the address. An account has it: 409. */
  private async findGuestByEmail(email: string): Promise<User | null> {
    const owner = await this.users.findByVerifiedEmail(email);
    if (owner !== null && owner.accountType !== ACCOUNT_TYPE.GUEST) {
      throw new ConflictException(IAM_ERROR.EMAIL_ALREADY_REGISTERED);
    }
    return owner;
  }

  private async requireGuest(guestAccessToken: string): Promise<string> {
    try {
      const guest =
        await this.guestAccess.validateAccessToken(guestAccessToken);
      return guest.guestUserId;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw new UnauthorizedException(IAM_ERROR.GUEST_ACCESS_INVALID);
      }
      throw error;
    }
  }

  private async customerRoleId(): Promise<string> {
    const role = await this.roles.findByCode(ROLE_CODE.CUSTOMER);
    if (role === null) {
      this.logger.error(
        'IAM configuration error: system role CUSTOMER is missing; run the IAM seed',
      );
      throw new ServiceUnavailableException(
        'Customer registration is unavailable',
      );
    }
    return role.id;
  }

  private async sendCode(email: string, code: string): Promise<void> {
    try {
      await this.emailSender.send({
        to: email,
        template: 'email-verification',
        code,
      });
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }
      throw new ServiceUnavailableException('Email delivery is unavailable');
    }
  }

  private hashCode(idHash: string, code: string): string {
    return createHmac('sha256', this.pepper)
      .update(`${idHash}:${code}`)
      .digest('base64url');
  }
}

function toUnverifiedPhone(phone: string | undefined): { phone?: string } {
  return phone === undefined || phone.trim() === ''
    ? {}
    : { phone: normalizePhone(phone) };
}

function newCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

function requireIdHash(registrationId: string): string {
  if (!REGISTRATION_ID_PATTERN.test(registrationId)) {
    throw codeInvalid();
  }
  return hashRegistrationId(registrationId);
}

function hashRegistrationId(registrationId: string): string {
  return createHash('sha256').update(registrationId).digest('hex');
}

function codeInvalid(): BadRequestException {
  return new BadRequestException(IAM_ERROR.REGISTRATION_CODE_INVALID);
}

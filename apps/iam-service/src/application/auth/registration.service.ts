import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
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
import {
  PURPOSE_EMAIL_VERIFICATION,
  RedisPurposeTokenStore,
} from '../../persistence/redis/purpose-token.store';
import { RoleRepository } from '../../repositories/role.repository';
import { UserRepository } from '../../repositories/user.repository';
import { ROLE_CODE } from '../constants/iam-auth';
import { GuestAccessService } from '../users/guest-access.service';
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
  private readonly cooldownSeconds: number;
  private readonly rateMax: number;
  private readonly rateWindowSeconds: number;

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
    this.cooldownSeconds = configService.getOrThrow<number>(
      'iam.emailVerificationCooldownSeconds',
    );
    this.rateMax = configService.getOrThrow<number>('iam.emailRateLimitMax');
    this.rateWindowSeconds = configService.getOrThrow<number>(
      'iam.emailRateLimitWindowSeconds',
    );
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

    if ((await this.users.findByVerifiedEmail(email)) !== null) {
      throw new ConflictException(IAM_ERROR.EMAIL_ALREADY_REGISTERED);
    }
    await this.customerRoleId();
    await this.enforceSendLimits(email);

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
    await this.enforceSendLimits(email);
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

    const user = await this.persist(registration, roleId);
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
        guestUpgraded: registration.guestUserId !== undefined,
      },
    });
    if (registration.guestUserId !== undefined) {
      await this.guestAccess.revokeAccessForGuest(registration.guestUserId);
    }
    return user;
  }

  private async persist(
    registration: PendingRegistration,
    roleId: string,
  ): Promise<User> {
    const { email, fullName, passwordHash, phone, guestUserId } = registration;
    // The confirmation also signs the person in.
    const lastLoginAt = new Date();
    try {
      if (guestUserId === undefined) {
        return await this.users.createAccount(
          {
            email,
            fullName,
            passwordHash,
            lastLoginAt,
            ...(phone === undefined ? {} : { phone }),
          },
          roleId,
        );
      }
      const upgraded = await this.users.upgradeGuest(
        guestUserId,
        { email, fullName, passwordHash, lastLoginAt },
        roleId,
      );
      if (upgraded === null) {
        throw new ConflictException(IAM_ERROR.GUEST_PROFILE_CHANGED);
      }
      return upgraded;
    } catch (error) {
      if (violatedUniqueConstraint(error) === IAM_UNIQUE.VERIFIED_EMAIL) {
        throw new ConflictException(IAM_ERROR.EMAIL_ALREADY_REGISTERED);
      }
      throw error;
    }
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

  /** Per email, shared by register and resend, so neither can flood an inbox. */
  private async enforceSendLimits(email: string): Promise<void> {
    const subject = createHash('sha256').update(email).digest('hex');
    const count = await this.limits.incrementRate(
      PURPOSE_EMAIL_VERIFICATION,
      subject,
      this.rateWindowSeconds,
    );
    if (
      count > this.rateMax ||
      !(await this.limits.acquireCooldown(
        PURPOSE_EMAIL_VERIFICATION,
        subject,
        this.cooldownSeconds,
      ))
    ) {
      throw new HttpException(
        'Please try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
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

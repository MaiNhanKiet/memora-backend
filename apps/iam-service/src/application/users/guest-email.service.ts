import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GUEST_VERIFICATION_OUTCOME,
  IAM_ERROR,
  type EmailCodeChallenge,
  type VerifyGuestEmailResponse,
} from '@app/contracts';
import { createHmac, randomInt, randomUUID } from 'node:crypto';
import type { User } from '../../../generated/prisma/client';
import {
  IAM_UNIQUE,
  violatedUniqueConstraint,
} from '../../persistence/prisma/unique-violation';
import { RedisGuestEmailCodeStore } from '../../persistence/redis/guest-email-code.store';
import { RedisPurposeTokenStore } from '../../persistence/redis/purpose-token.store';
import { UserRepository } from '../../repositories/user.repository';
import {
  enforceEmailCodeLimits,
  readEmailCodeLimits,
  type EmailCodeLimits,
} from '../auth/email-code-limits';
import {
  EMAIL_SENDER,
  emailDeliveryUnavailable,
  type EmailSender,
} from '../auth/email-sender';
import {
  normalizeEmail,
  normalizeFullName,
  normalizePhone,
} from '../auth/identity-input';
import { ACCOUNT_TYPE, isActiveUserStatus } from '../constants/iam-status';
import { GuestAccessService } from './guest-access.service';

/** Part of the hash: a code works only for what it was sent for, and only for who asked for it. */
type Purpose =
  readonly ['GUEST_ACCESS'] | readonly ['CLAIM_REQUESTER', staffUserId: string];

const GUEST_ACCESS: Purpose = ['GUEST_ACCESS'];

const GUEST_ACCESS_MAIL = {
  title: 'Xác nhận email của bạn',
  body: 'Dùng mã dưới đây để đặt nhẫn hoặc xem đơn hàng, yêu cầu bảo hành của bạn. Không đưa mã này cho người khác.',
};
const REQUESTER_MAIL = {
  title: 'Xác nhận email tại cửa hàng',
  body: 'Bạn đang gửi yêu cầu bảo hành, bảo dưỡng tại cửa hàng. Đọc mã dưới đây cho nhân viên để xác nhận email của bạn.',
};

const DEFAULT_GUEST_NAME = 'Khách hàng';

/** The owner of an address can change between the read and the write; read it again this often. */
const MAX_ATTEMPTS = 3;

/** People without an account: a proven email address is all that says who they are. */
@Injectable()
export class GuestEmailService {
  private readonly logger = new Logger(GuestEmailService.name);
  private readonly pepper: string;
  private readonly ttlSeconds: number;
  private readonly sendLimits: EmailCodeLimits;

  constructor(
    private readonly users: UserRepository,
    private readonly codes: RedisGuestEmailCodeStore,
    private readonly limits: RedisPurposeTokenStore,
    private readonly guestAccess: GuestAccessService,
    @Inject(EMAIL_SENDER) private readonly emailSender: EmailSender,
    config: ConfigService,
  ) {
    this.pepper = config.getOrThrow<string>('iam.purposeTokenPepper');
    this.ttlSeconds = config.getOrThrow<number>(
      'iam.emailVerificationTtlSeconds',
    );
    this.sendLimits = readEmailCodeLimits(config);
  }

  /** The same answer for every address: who has it is told only to the person who proves it. */
  sendAccessCode(email: string): Promise<EmailCodeChallenge> {
    return this.send(GUEST_ACCESS, email, GUEST_ACCESS_MAIL);
  }

  /**
   * Finds or creates the guest of the proven address. When it belongs to an account, the answer only
   * says so: no user id and no access.
   */
  async verifyAccessCode(input: {
    challengeId: string;
    code: string;
    fullName?: string;
    guestSessionToken?: string;
  }): Promise<VerifyGuestEmailResponse> {
    // Before the code is used: a typing mistake or an old cart must not cost the person their code.
    const fullName =
      input.fullName === undefined
        ? DEFAULT_GUEST_NAME
        : normalizeFullName(input.fullName);
    if (input.guestSessionToken !== undefined) {
      await this.guestAccess.validateSession(input.guestSessionToken);
    }
    const email = await this.use(GUEST_ACCESS, input.challengeId, input.code);
    const user = await this.findOrCreate({ email, fullName });
    if (user.accountType !== ACCOUNT_TYPE.GUEST) {
      return { outcome: GUEST_VERIFICATION_OUTCOME.ACCOUNT_EXISTS, email };
    }
    return {
      outcome: GUEST_VERIFICATION_OUTCOME.GUEST_VERIFIED,
      email,
      userId: user.id,
      ...(await this.guestAccess.issueAccessToken(
        user.id,
        input.guestSessionToken,
      )),
    };
  }

  sendRequesterCode(
    staffUserId: string,
    email: string,
  ): Promise<EmailCodeChallenge> {
    return this.send(['CLAIM_REQUESTER', staffUserId], email, REQUESTER_MAIL);
  }

  /** The user of a person at the counter: an account, a guest, or a new guest. */
  async confirmRequester(input: {
    staffUserId: string;
    challengeId: string;
    code: string;
    fullName: string;
    phone?: string;
  }): Promise<string> {
    // Before the code is used: a typing mistake must not cost the person their code.
    const fullName = normalizeFullName(input.fullName);
    const phone =
      input.phone === undefined ? undefined : normalizePhone(input.phone);
    const email = await this.use(
      ['CLAIM_REQUESTER', input.staffUserId],
      input.challengeId,
      input.code,
    );
    const user = await this.findOrCreate({
      email,
      fullName,
      ...(phone === undefined ? {} : { phone }),
    });
    if (phone !== undefined && user.phone === null) {
      await this.users.fillGuestPhone(user.id, phone);
    }
    return user.id;
  }

  /** The active user who proved this address, as an account or a guest; a new guest when nobody did. */
  private async findOrCreate(guest: {
    email: string;
    fullName: string;
    phone?: string;
  }): Promise<User> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const owner = await this.users.findByVerifiedEmail(guest.email);
      if (owner !== null) {
        assertActive(owner);
        return owner;
      }
      try {
        return await this.users.createGuestByVerifiedEmail(guest);
      } catch (error) {
        // The same address was proven at the same moment: that row is the person.
        if (violatedUniqueConstraint(error) !== IAM_UNIQUE.VERIFIED_EMAIL) {
          throw error;
        }
      }
    }
    throw new ConflictException(IAM_ERROR.GUEST_PROFILE_CHANGED);
  }

  private async send(
    purpose: Purpose,
    typedEmail: string,
    mail: { readonly title: string; readonly body: string },
  ): Promise<EmailCodeChallenge> {
    const email = normalizeEmail(typedEmail);
    await enforceEmailCodeLimits(this.limits, this.sendLimits, email);
    const challengeId = randomUUID();
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.codes.save(
      challengeId,
      { email, codeHash: this.hash(purpose, challengeId, code) },
      this.ttlSeconds,
    );
    try {
      await this.emailSender.send({
        to: email,
        template: 'email-verification',
        code,
        ...mail,
      });
    } catch (error) {
      await this.codes.discard(challengeId).catch(() => {
        this.logger.error('Email code cleanup failed');
      });
      throw error instanceof ServiceUnavailableException
        ? error
        : emailDeliveryUnavailable();
    }
    return {
      challengeId,
      expiresInSeconds: this.ttlSeconds,
      retryAfterSeconds: this.sendLimits.cooldownSeconds,
    };
  }

  private async use(
    purpose: Purpose,
    challengeId: string,
    code: string,
  ): Promise<string> {
    const email = await this.codes.consume(
      challengeId,
      this.hash(purpose, challengeId, code),
    );
    if (email === null) {
      throw new BadRequestException(IAM_ERROR.EMAIL_CODE_INVALID);
    }
    return email;
  }

  private hash(purpose: Purpose, challengeId: string, code: string): string {
    return createHmac('sha256', this.pepper)
      .update(JSON.stringify([...purpose, challengeId, code]))
      .digest('base64url');
  }
}

function assertActive(user: User): void {
  if (!isActiveUserStatus(user.status)) {
    throw new ForbiddenException(IAM_ERROR.GUEST_PROFILE_LOCKED);
  }
}

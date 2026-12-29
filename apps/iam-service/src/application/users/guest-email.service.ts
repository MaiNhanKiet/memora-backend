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
  GUEST_ACCESS_SCOPE,
  GUEST_EMAIL_OUTCOME,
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
  readonly ['CLAIM_ACCESS'] | readonly ['CLAIM_REQUESTER', staffUserId: string];

const CLAIM_ACCESS: Purpose = ['CLAIM_ACCESS'];

const CLAIM_ACCESS_MAIL = {
  title: 'Xem yêu cầu bảo hành, bảo dưỡng',
  body: 'Dùng mã dưới đây để xem các yêu cầu bảo hành, bảo dưỡng của bạn. Không đưa mã này cho người khác.',
};
const REQUESTER_MAIL = {
  title: 'Xác nhận email tại cửa hàng',
  body: 'Bạn đang gửi yêu cầu bảo hành, bảo dưỡng tại cửa hàng. Đọc mã dưới đây cho nhân viên để xác nhận email của bạn.',
};

/** The owner of an address can change between the read and the write; read it again this often. */
const MAX_ATTEMPTS = 3;

/** People without an account who prove an email address, for after-sales claims only. */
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
    return this.send(CLAIM_ACCESS, email, CLAIM_ACCESS_MAIL);
  }

  async verifyAccessCode(
    challengeId: string,
    code: string,
  ): Promise<VerifyGuestEmailResponse> {
    const email = await this.use(CLAIM_ACCESS, challengeId, code);
    const user = await this.users.findByVerifiedEmail(email);
    if (user === null) {
      return { outcome: GUEST_EMAIL_OUTCOME.NO_CLAIMS };
    }
    if (user.accountType !== ACCOUNT_TYPE.GUEST) {
      return { outcome: GUEST_EMAIL_OUTCOME.ACCOUNT_EXISTS };
    }
    assertActive(user);
    return {
      outcome: GUEST_EMAIL_OUTCOME.GUEST_VERIFIED,
      ...(await this.guestAccess.issueAccessToken(
        user.id,
        undefined,
        GUEST_ACCESS_SCOPE.CLAIMS,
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
    buyerUserId: string;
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
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      try {
        const user = await this.findRequester(email, input.buyerUserId);
        if (user !== null) {
          if (phone !== undefined) {
            await this.users.fillGuestPhone(user.id, phone);
          }
          return user.id;
        }
        const created = await this.users.createGuestByVerifiedEmail({
          email,
          fullName,
          ...(phone === undefined ? {} : { phone }),
        });
        return created.id;
      } catch (error) {
        // The same address was proven at the same moment: that row is the person.
        if (violatedUniqueConstraint(error) !== IAM_UNIQUE.VERIFIED_EMAIL) {
          throw error;
        }
      }
    }
    throw new ConflictException(IAM_ERROR.GUEST_PROFILE_CHANGED);
  }

  private async findRequester(
    email: string,
    buyerUserId: string,
  ): Promise<User | null> {
    const owner = await this.users.findByVerifiedEmail(email);
    if (owner !== null) {
      assertActive(owner);
      return owner;
    }
    const buyer = await this.users.findById(buyerUserId);
    if (
      buyer?.accountType !== ACCOUNT_TYPE.GUEST ||
      buyer.email?.toLowerCase() !== email ||
      buyer.emailVerifiedAt !== null
    ) {
      return null;
    }
    assertActive(buyer);
    return (await this.users.markGuestEmailVerified(buyer.id, buyer.email))
      ? buyer
      : null;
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

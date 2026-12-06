import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseVerifiedActor, requireCustomerActor } from '@app/common';
import type {
  ConsumeMemoryInviteOtpRequest,
  ConsumeMemoryPinResetOtpRequest,
  MemoryInviteOtpRequest,
  MemoryPinResetOtpRequest,
} from '@app/contracts';
import { isEmail, isUUID } from 'class-validator';
import { createHash, createHmac, randomInt, randomUUID } from 'node:crypto';
import { RedisMemoryPinResetOtpStore } from '../../persistence/redis/memory-pin-reset-otp.store';
import { OTP_TTL_SECONDS } from '../../persistence/redis/registration-otp.store';
import { CustomerIdentityRepository } from '../../repositories/customer-identity.repository';
import { UserRepository } from '../../repositories/user.repository';
import { hasVerifiedEmail, isActiveUserStatus } from '../constants/iam-status';
import { EMAIL_SENDER, type EmailSender } from './email-sender';

@Injectable()
export class MemoryPinResetOtpService {
  constructor(
    private readonly users: UserRepository,
    private readonly identities: CustomerIdentityRepository,
    private readonly store: RedisMemoryPinResetOtpStore,
    private readonly config: ConfigService,
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender,
  ) {}

  async issue(request: MemoryPinResetOtpRequest) {
    const subject = await this.subject(request);
    const challengeId = randomUUID();
    const otp = randomInt(1_000_000).toString().padStart(6, '0');
    const retryAfterSeconds = this.config.getOrThrow<number>(
      'iam.emailVerificationCooldownSeconds',
    );
    const allowed = await this.store.issue(
      subject.userId,
      challengeId,
      this.hash(subject, challengeId, otp),
      retryAfterSeconds,
      this.config.getOrThrow<number>('iam.emailRateLimitMax'),
      this.config.getOrThrow<number>('iam.emailRateLimitWindowSeconds'),
    );
    if (!allowed)
      throw new HttpException(
        'Please try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    await this.sender.send({
      template: 'security-notice',
      to: subject.email,
      subject: 'MEMORA – Mã đặt lại PIN Ký Ức Số',
      text: `Mã đặt lại PIN của bạn là ${otp}. Mã có hiệu lực trong 5 phút.`,
    });
    return {
      challengeId,
      retryAfterSeconds,
      expiresInSeconds: OTP_TTL_SECONDS,
      maskedEmail: subject.email.replace(/^(.).*(@.+)$/, '$1***$2'),
    };
  }

  async issueInvitation(request: MemoryInviteOtpRequest) {
    const invitation = this.invitation(request);
    const challengeId = randomUUID();
    const otp = randomInt(1_000_000).toString().padStart(6, '0');
    const retryAfterSeconds = this.config.getOrThrow<number>(
      'iam.emailVerificationCooldownSeconds',
    );
    const allowed = await this.store.issue(
      invitation.subjectKey,
      challengeId,
      this.hashInvitation(invitation, challengeId, otp),
      retryAfterSeconds,
      this.config.getOrThrow<number>('iam.emailRateLimitMax'),
      this.config.getOrThrow<number>('iam.emailRateLimitWindowSeconds'),
    );
    if (!allowed)
      throw new HttpException(
        'Please try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    await this.sender.send({
      template: 'security-notice',
      to: invitation.granteeEmail,
      subject: 'MEMORA – Mã xác minh lời mời Ký Ức Số',
      text: `Mã xác minh lời mời của bạn là ${otp}. Mã có hiệu lực trong 5 phút.`,
    });
    return {
      challengeId,
      retryAfterSeconds,
      expiresInSeconds: OTP_TTL_SECONDS,
      maskedEmail: invitation.granteeEmail.replace(/^(.).*(@.+)$/, '$1***$2'),
    };
  }

  async consumeInvitation(request: ConsumeMemoryInviteOtpRequest) {
    if (
      !request.invitation ||
      !isUUID(request.challengeId) ||
      !/^\d{6}$/.test(request.otp)
    ) {
      throw new BadRequestException('Invalid Memory invitation challenge');
    }
    const invitation = this.invitation(request.invitation);
    return this.verify(
      await this.store.consume(
        invitation.subjectKey,
        request.challengeId,
        this.hashInvitation(invitation, request.challengeId, request.otp),
      ),
    );
  }

  private invitation(request: MemoryInviteOtpRequest) {
    if (
      !isUUID(request.grantId) ||
      !isEmail(request.granteeEmail) ||
      request.granteeEmail.length > 254 ||
      !/^[a-f0-9]{64}$/.test(request.invitationHash)
    ) {
      throw new BadRequestException(
        'Invalid Memory invitation verification scope',
      );
    }
    const granteeEmail = request.granteeEmail.trim().toLowerCase();
    return {
      ...request,
      granteeEmail,
      subjectKey: `invite-${createHash('sha256').update(granteeEmail).digest('hex')}`,
    };
  }

  private hashInvitation(
    request: MemoryInviteOtpRequest,
    challengeId: string,
    otp: string,
  ) {
    return createHmac(
      'sha256',
      this.config.getOrThrow<string>('iam.purposeTokenPepper'),
    )
      .update(
        JSON.stringify([
          'MEMORY_INVITATION',
          request.grantId,
          request.granteeEmail,
          request.invitationHash,
          challengeId,
          otp,
        ]),
      )
      .digest('base64url');
  }

  async consume(request: ConsumeMemoryPinResetOtpRequest) {
    if (
      !request.reset ||
      !isUUID(request.challengeId) ||
      !/^\d{6}$/.test(request.otp)
    ) {
      throw new BadRequestException('Invalid Memory PIN reset challenge');
    }
    const subject = await this.subject(request.reset);
    const result = await this.store.consume(
      subject.userId,
      request.challengeId,
      this.hash(subject, request.challengeId, request.otp),
    );
    return this.verify(result);
  }

  private verify(result: unknown) {
    if (result === 'locked')
      throw new HttpException(
        'Too many attempts',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    if (result !== 'valid')
      throw new UnauthorizedException('Invalid verification code');
    return { verified: true };
  }

  private async subject(request: MemoryPinResetOtpRequest) {
    const actor = requireCustomerActor(parseVerifiedActor(request.actor));
    if (!isUUID(request.cardId) || !/^[a-f0-9]{64}$/.test(request.pinBinding)) {
      throw new BadRequestException('Invalid Memory PIN reset scope');
    }
    const [user, identity] = await Promise.all([
      this.users.findById(actor.userId),
      this.identities.findPrimaryByUserId(actor.userId),
    ]);
    if (
      !user ||
      !isActiveUserStatus(user.status) ||
      !hasVerifiedEmail(user.emailVerifiedAt) ||
      identity?.id !== actor.customerIdentityId
    ) {
      throw new ForbiddenException('A verified account email is required');
    }
    return {
      ...actor,
      email: user.email,
      cardId: request.cardId.toLowerCase(),
      pinBinding: request.pinBinding,
    };
  }

  private hash(
    subject: {
      userId: string;
      customerIdentityId: string;
      email: string;
      cardId: string;
      pinBinding: string;
    },
    challengeId: string,
    otp: string,
  ) {
    return createHmac(
      'sha256',
      this.config.getOrThrow<string>('iam.purposeTokenPepper'),
    )
      .update(
        JSON.stringify([
          'MEMORY_PIN_RESET',
          subject.userId,
          subject.customerIdentityId,
          subject.email,
          subject.cardId,
          subject.pinBinding,
          challengeId,
          otp,
        ]),
      )
      .digest('base64url');
  }
}

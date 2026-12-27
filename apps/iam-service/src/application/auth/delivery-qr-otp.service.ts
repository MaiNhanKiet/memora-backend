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
import { parseVerifiedActor, requireCustomerIdentity } from '@app/common';
import type {
  ConsumeDeliveryQrOtpRequest,
  DeliveryQrOtpRequest,
} from '@app/contracts';
import { isUUID } from 'class-validator';
import { createHash, createHmac, randomInt, randomUUID } from 'node:crypto';
import { UserRepository } from '../../repositories/user.repository';
import { RedisMemoryPinResetOtpStore } from '../../persistence/redis/memory-pin-reset-otp.store';
import { OTP_TTL_SECONDS } from '../../persistence/redis/otp.constants';
import {
  ACCOUNT_TYPE,
  canHoldSession,
  hasVerifiedEmail,
  isActiveUserStatus,
} from '../constants/iam-status';
import { EMAIL_SENDER, type EmailSender } from './email-sender';

@Injectable()
export class DeliveryQrOtpService {
  constructor(
    private readonly users: UserRepository,
    private readonly store: RedisMemoryPinResetOtpStore,
    private readonly config: ConfigService,
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender,
  ) {}

  async issue(request: DeliveryQrOtpRequest) {
    const subject = await this.subject(request);
    const challengeId = randomUUID();
    const otp = randomInt(1_000_000).toString().padStart(6, '0');
    const retryAfterSeconds = this.config.getOrThrow<number>(
      'iam.emailVerificationCooldownSeconds',
    );
    const allowed = await this.store.issue(
      subject.key,
      challengeId,
      this.hash(subject, request, challengeId, otp),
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
      subject: 'MEMORA – Mã cấp lại QR nhận nhẫn',
      text: `Mã cấp lại QR nhận nhẫn là ${otp}. Mã có hiệu lực trong 5 phút.`,
    });
    return {
      challengeId,
      retryAfterSeconds,
      expiresInSeconds: OTP_TTL_SECONDS,
      maskedEmail: subject.email.replace(/^(.).*(@.+)$/, '$1***$2'),
    };
  }

  async consume(request: ConsumeDeliveryQrOtpRequest) {
    if (
      !request.scope ||
      !isUUID(request.challengeId) ||
      !/^\d{6}$/.test(request.otp)
    )
      throw new BadRequestException('Invalid delivery QR challenge');
    const subject = await this.subject(request.scope);
    const result = await this.store.consume(
      subject.key,
      request.challengeId,
      this.hash(subject, request.scope, request.challengeId, request.otp),
    );
    if (result === 'locked')
      throw new HttpException(
        'Too many attempts',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    if (result !== 'valid')
      throw new UnauthorizedException('Invalid verification code');
    return { verified: true };
  }

  private async subject(request: DeliveryQrOtpRequest) {
    const actor = parseVerifiedActor(request.actor);
    // `users.id` of the order owner; the field keeps its old name until step 3 of V3.
    const ownerId = requireCustomerIdentity(actor);
    if (
      !isUUID(request.orderId) ||
      !isUUID(request.sessionId) ||
      !/^[a-f0-9]{64}$/.test(request.qrBinding)
    )
      throw new BadRequestException('Invalid delivery QR verification scope');
    const owner = await this.users.findById(ownerId);
    const isOwner =
      owner !== null &&
      (actor.kind === 'USER'
        ? owner.id === actor.userId && canHoldSession(owner)
        : owner.accountType === ACCOUNT_TYPE.GUEST &&
          isActiveUserStatus(owner.status) &&
          hasVerifiedEmail(owner.emailVerifiedAt));
    const email = isOwner ? owner.email : null;
    if (!email)
      throw new ForbiddenException('A verified owner email is required');
    const normalized = email.trim().toLowerCase();
    return {
      ownerId,
      email: normalized,
      key:
        'delivery-qr-' + createHash('sha256').update(normalized).digest('hex'),
    };
  }

  private hash(
    subject: { ownerId: string; email: string },
    request: DeliveryQrOtpRequest,
    challengeId: string,
    otp: string,
  ) {
    return createHmac(
      'sha256',
      this.config.getOrThrow<string>('iam.purposeTokenPepper'),
    )
      .update(
        JSON.stringify([
          'DELIVERY_QR_REISSUE',
          subject.ownerId,
          subject.email,
          request.orderId,
          request.sessionId,
          request.qrBinding,
          challengeId,
          otp,
        ]),
      )
      .digest('base64url');
  }
}

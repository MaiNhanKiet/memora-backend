import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  parseVerifiedActor,
  requireCustomerActor,
  requireCustomerIdentity,
} from '@app/common';
import { createHash } from 'node:crypto';
import { isUUID } from 'class-validator';
import type {
  ChangePinRequest,
  ChangePinResponse,
  ResetPinRequest,
  ResetPinResponse,
  RequestPinResetChallengeRequest,
  SetupPinRequest,
  SetupPinResponse,
} from '@app/contracts';
import {
  MEMORY_CARD_REPOSITORY,
  type MemoryCardRepository,
  type MemoryCardWithGrantsRecord,
} from './memory-card.repository';
import { PinHasher } from './pin-hasher';
import {
  MEMORY_PIN_RESET_OTP,
  type MemoryPinResetOtp,
} from './memory-pin-reset-otp.port';
import { assertValidPinFormat, verifyCardPinWithLockout } from './pin-policy';

async function loadOwnedCard(
  cardRepository: MemoryCardRepository,
  cardId: string,
  customerIdentityId: string,
  forbiddenMessage: string,
): Promise<MemoryCardWithGrantsRecord> {
  const card = await cardRepository.findById(cardId);
  if (!card) {
    throw new NotFoundException('Memory card not found');
  }
  if (card.ownerCustomerIdentityId !== customerIdentityId) {
    throw new ForbiddenException(forbiddenMessage);
  }
  return card;
}

@Injectable()
export class SetupPinUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    private readonly pinHasher: PinHasher,
  ) {}

  async execute(request: SetupPinRequest): Promise<SetupPinResponse> {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);

    const card = await loadOwnedCard(
      this.cardRepository,
      request.cardId,
      customerIdentityId,
      'Only the card owner can setup PIN',
    );
    if (card.pinHash) {
      throw new BadRequestException(
        'PIN has already been configured. Use PUT to change PIN.',
      );
    }
    if (card.status !== 'ACTIVE') {
      throw new ConflictException('Memory card must be ACTIVE to set its PIN');
    }
    assertValidPinFormat(request.pin, 'PIN must be 4 to 6 numeric digits');

    const hash = await this.pinHasher.hash(request.pin);
    const updated = await this.cardRepository.setupPin(card.id, hash);
    if (!updated) {
      throw new ConflictException('Memory card or PIN changed during setup');
    }

    return {
      success: true,
      message: 'Mã PIN đã được thiết lập thành công',
      updatedAt:
        updated.pinUpdatedAt?.toISOString() ?? new Date().toISOString(),
    };
  }
}

@Injectable()
export class ChangePinUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    private readonly pinHasher: PinHasher,
  ) {}

  async execute(request: ChangePinRequest): Promise<ChangePinResponse> {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);

    const card = await loadOwnedCard(
      this.cardRepository,
      request.cardId,
      customerIdentityId,
      'Only the card owner can change PIN',
    );
    if (card.status !== 'ACTIVE') {
      throw new ConflictException(
        'Memory card must be ACTIVE to change its PIN',
      );
    }
    if (!card.pinHash) {
      throw new BadRequestException(
        'Card does not have a PIN yet. Use POST to setup PIN.',
      );
    }

    await verifyCardPinWithLockout({
      cardId: card.id,
      pinHash: card.pinHash,
      pinLockedUntil: card.pinLockedUntil,
      inputPin: request.currentPin,
      missingPinMessage: 'Mã PIN hiện tại không chính xác.',
      lockedMessage: (waitMinutes) =>
        `Thẻ đang bị tạm khóa do nhập sai PIN quá nhiều lần. Vui lòng thử lại sau ${waitMinutes} phút.`,
      wrongPinMessages: {
        locked:
          'Mã PIN hiện tại không chính xác. Thẻ đã bị khóa 15 phút do nhập sai 5 lần.',
        remaining: (left) =>
          `Mã PIN hiện tại không chính xác. Bạn còn ${left} lần thử.`,
      },
      pinHasher: this.pinHasher,
      cardRepository: this.cardRepository,
      requireNonEmptyInput: false,
    });

    assertValidPinFormat(request.newPin, 'Mã PIN mới phải gồm 4 đến 6 chữ số');

    const newHash = await this.pinHasher.hash(request.newPin);
    const updated = await this.cardRepository.changeVerifiedPin(
      card.id,
      card.pinHash,
      newHash,
    );
    if (!updated) {
      throw new ForbiddenException(
        'Trạng thái mã PIN đã thay đổi. Vui lòng thử lại.',
      );
    }

    return {
      success: true,
      message: 'Đổi mã PIN thành công',
      updatedAt:
        updated.pinUpdatedAt?.toISOString() ?? new Date().toISOString(),
    };
  }
}

@Injectable()
export class ResetPinUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    private readonly pinHasher: PinHasher,
    @Inject(MEMORY_PIN_RESET_OTP)
    private readonly otp: MemoryPinResetOtp,
  ) {}

  async requestChallenge(request: RequestPinResetChallengeRequest) {
    const card = await this.loadResetCard(request);
    return this.otp.issue({
      actor: request.actor,
      cardId: card.id,
      pinBinding: createHash('sha256').update(card.pinHash).digest('hex'),
    });
  }

  async execute(request: ResetPinRequest): Promise<ResetPinResponse> {
    const card = await this.loadResetCard(request);
    assertValidPinFormat(request.newPin, 'Mã PIN mới phải gồm 4 đến 6 chữ số');
    if (!isUUID(request.challengeId) || !/^\d{6}$/.test(request.otp)) {
      throw new BadRequestException('Mã xác minh OTP không hợp lệ');
    }
    await this.otp.consume({
      reset: {
        actor: request.actor,
        cardId: card.id,
        pinBinding: createHash('sha256').update(card.pinHash).digest('hex'),
      },
      challengeId: request.challengeId,
      otp: request.otp,
    });

    const newHash = await this.pinHasher.hash(request.newPin);
    const updated = await this.cardRepository.resetVerifiedPin(
      card.id,
      card.pinHash,
      newHash,
    );
    if (!updated)
      throw new ConflictException('Memory card or PIN changed during reset');

    return {
      success: true,
      message: 'Đặt lại mã PIN thành công',
      updatedAt:
        updated.pinUpdatedAt?.toISOString() ?? new Date().toISOString(),
    };
  }

  private async loadResetCard(request: RequestPinResetChallengeRequest) {
    const actor = requireCustomerActor(parseVerifiedActor(request.actor));
    const card = await loadOwnedCard(
      this.cardRepository,
      request.cardId,
      actor.customerIdentityId,
      'Only the card owner can reset PIN',
    );
    if (card.status !== 'ACTIVE' || !card.pinHash) {
      throw new ConflictException(
        'An active Memory card with an existing PIN is required',
      );
    }
    return { id: card.id, pinHash: card.pinHash };
  }
}

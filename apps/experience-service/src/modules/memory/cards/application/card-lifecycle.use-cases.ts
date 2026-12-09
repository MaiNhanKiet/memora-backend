import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { parseVerifiedActor, requireCustomerIdentity } from '@app/common';
import { isUUID } from 'class-validator';
import type {
  ActivateMemoryAfterHandoverRequest,
  ActivateMemoryAfterHandoverResponse,
  ActivateCardRequest,
  MemoryCardDetailResponse,
  ProvisionMemoryCardRequest,
  SetCardArTargetRequest,
  SetCardArTargetResponse,
} from '@app/contracts';
import {
  AR_TARGET_SIGNER,
  withArTarget,
  type ArTargetSigner,
} from './ar-target-signer.port';
import {
  MEMORY_ACTIVATION_ELIGIBILITY,
  type MemoryActivationEligibility,
} from './memory-activation-eligibility.port';
import { toMemoryCardDetail } from './memory-card.mapper';
import {
  MEMORY_CARD_REPOSITORY,
  type MemoryCardRepository,
} from './memory-card.repository';
import {
  MEMORY_PROVISIONING_RING,
  type MemoryProvisioningRingReader,
} from './memory-provisioning-ring.port';
import { PinHasher } from './pin-hasher';
import { assertValidPinFormat } from './pin-policy';

@Injectable()
export class ProvisionMemoryCardUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    @Inject(MEMORY_PROVISIONING_RING)
    private readonly rings: MemoryProvisioningRingReader,
  ) {}

  async execute(
    request: ProvisionMemoryCardRequest,
  ): Promise<MemoryCardDetailResponse> {
    const ownerCustomerIdentityId = requireCustomerIdentity(
      parseVerifiedActor(request.actor),
    );
    if (!isUUID(request.orderId) || !isUUID(request.ringItemId)) {
      throw new BadRequestException('orderId and ringItemId must be UUIDs');
    }
    if (!request.ownerCustomerIdentityId) {
      throw new BadRequestException('ownerCustomerIdentityId is required');
    }
    if (
      request.ownerCustomerIdentityId.toLowerCase() !==
      ownerCustomerIdentityId.toLowerCase()
    ) {
      throw new ForbiddenException(
        'Only the ring item owner can provision a Memory card',
      );
    }
    if (!request.ownerEmail) {
      throw new BadRequestException('ownerEmail is required');
    }

    const ringItemId = request.ringItemId.toLowerCase();
    const item = await this.rings.find({
      orderId: request.orderId.toLowerCase(),
      ringItemId,
      actor: request.actor,
    });
    if (!item) {
      throw new NotFoundException(
        'Ring item not found in this order or access denied',
      );
    }
    if (
      !item.memoryEnabled ||
      !['FINGERPRINT', 'SOUNDWAVE'].includes(item.personalizationPackage)
    ) {
      throw new BadRequestException(
        'Memory card requires a personalized ring with Memory enabled',
      );
    }

    const card = await this.cardRepository.provisionCard({
      ringItemId,
      ownerCustomerIdentityId,
      ownerEmail: request.ownerEmail,
    });

    return toMemoryCardDetail(card, true);
  }
}

// personalization/ar/{designId}/{ringItemId}/target.png
const AR_TARGET_KEY_PATTERN =
  /^personalization\/ar\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/target\.png$/i;

/** Internal (Operations only, behind the internal gRPC guard): records the AR target key. */
@Injectable()
export class SetCardArTargetUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
  ) {}

  async execute(
    request: SetCardArTargetRequest,
  ): Promise<SetCardArTargetResponse> {
    const match = AR_TARGET_KEY_PATTERN.exec(request.arTargetAssetKey ?? '');
    if (
      !isUUID(request.ringItemId) ||
      !match ||
      !isUUID(match[1]) ||
      match[2].toLowerCase() !== request.ringItemId.toLowerCase()
    ) {
      throw new BadRequestException(
        'arTargetAssetKey must be personalization/ar/{uuid}/{ringItemId}/target.png',
      );
    }
    const updated = await this.cardRepository.setArTargetAssetKey(
      request.ringItemId.toLowerCase(),
      request.arTargetAssetKey,
    );
    return { updated };
  }
}

@Injectable()
export class ActivateCardUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    private readonly pinHasher: PinHasher,
    @Inject(MEMORY_ACTIVATION_ELIGIBILITY)
    private readonly eligibility: MemoryActivationEligibility,
    @Inject(AR_TARGET_SIGNER)
    private readonly arTargetSigner: ArTargetSigner,
  ) {}

  async afterHandover(
    request: ActivateMemoryAfterHandoverRequest,
  ): Promise<ActivateMemoryAfterHandoverResponse> {
    if (
      ![request.orderId, request.ringItemId, request.handoverId].every((id) =>
        isUUID(id),
      )
    ) {
      throw new BadRequestException(
        'Invalid Memory activation handover identifiers',
      );
    }
    const ownerIdentity = await this.eligibility.getHandoverOwner(request);
    if (!ownerIdentity) {
      return { activated: false, reason: 'MEMORY_NOT_ENABLED' };
    }
    const card = await this.cardRepository.findByRingItemId(request.ringItemId);
    if (!card || card.ownerCustomerIdentityId !== ownerIdentity) {
      throw new ConflictException(
        'Memory card is not provisioned for the confirmed owner',
      );
    }
    if (card.status === 'ACTIVE') return { activated: true };
    if (card.status !== 'PENDING') {
      return { activated: false, reason: 'CARD_NOT_PENDING' };
    }
    const activated = await this.cardRepository.activateCard(card.id);
    if (
      activated ||
      (await this.cardRepository.findByRingItemId(request.ringItemId))
        ?.status === 'ACTIVE'
    ) {
      return { activated: true };
    }
    throw new ConflictException('Memory card changed during activation');
  }

  async execute(
    request: ActivateCardRequest,
  ): Promise<MemoryCardDetailResponse> {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);

    const card = await this.cardRepository.findById(request.cardId);
    if (!card) {
      throw new NotFoundException('Memory card not found');
    }

    if (card.ownerCustomerIdentityId !== customerIdentityId) {
      throw new ForbiddenException(
        'Only the card owner can activate this memory card',
      );
    }

    if (card.status !== 'PENDING') {
      throw new BadRequestException(
        `Memory card cannot be activated from status ${card.status}`,
      );
    }

    if (request.initialPin) {
      assertValidPinFormat(
        request.initialPin,
        'PIN must be 4 to 6 numeric digits',
      );
    }
    if (!(await this.eligibility.isEligible(card.ringItemId, request.actor))) {
      throw new ConflictException(
        'The order does not meet the Memory activation requirements',
      );
    }
    const initialPinHash = request.initialPin
      ? await this.pinHasher.hash(request.initialPin)
      : undefined;

    const updated = await this.cardRepository.activateCard(
      card.id,
      initialPinHash,
    );
    if (!updated) {
      throw new ConflictException('The memory card is no longer pending');
    }

    return withArTarget(
      toMemoryCardDetail(updated, true),
      updated,
      this.arTargetSigner,
    );
  }
}

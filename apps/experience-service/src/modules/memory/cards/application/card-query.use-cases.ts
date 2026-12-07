import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { parseVerifiedActor, requireCustomerIdentity } from '@app/common';
import type {
  GetCardByRingItemIdRequest,
  GetCardDetailRequest,
  ListMyCardsRequest,
  ListMyCardsResponse,
  MemoryActivationState,
  MemoryCardDetailResponse,
} from '@app/contracts';
import {
  hasCardOwnerOrGrantAccess,
  toMemoryCardDetail,
  toMemoryCardSummary,
} from './memory-card.mapper';
import {
  MEMORY_ACTIVATION_ELIGIBILITY,
  type MemoryActivationEligibility,
} from './memory-activation-eligibility.port';
import {
  MEMORY_CARD_REPOSITORY,
  type MemoryCardRepository,
} from './memory-card.repository';

/**
 * G12.1b, derived from existing data (no new column). ACTIVE card: ACTIVE. PENDING card: while the
 * sale handover is not completed it waits (WAITING_HANDOVER); once it is completed the activation
 * after handover has run (for example it ended with MEMORY_NOT_ENABLED) and the card is still not
 * active: FAILED. When Operations cannot be reached the state is left out instead of failing the read.
 */
async function activationStateOf(
  card: { readonly status: string; readonly ringItemId: string },
  eligibility: MemoryActivationEligibility,
): Promise<MemoryActivationState | undefined> {
  if (card.status === 'ACTIVE') return 'ACTIVE';
  if (card.status !== 'PENDING') return undefined;
  try {
    return (await eligibility.isHandoverCompleted(card.ringItemId))
      ? 'FAILED'
      : 'WAITING_HANDOVER';
  } catch {
    return undefined;
  }
}

@Injectable()
export class ListMyCardsUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
  ) {}

  async execute(request: ListMyCardsRequest): Promise<ListMyCardsResponse> {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);

    const page = Math.max(1, request.page ?? 1);
    const limit = Math.max(1, Math.min(100, request.limit ?? 20));
    const skip = (page - 1) * limit;

    const { items, total } = await this.cardRepository.listCardsByOwner(
      customerIdentityId,
      skip,
      limit,
    );

    const now = new Date();
    return {
      items: items.map((card) => toMemoryCardSummary(card, now)),
      total,
      page,
      limit,
    };
  }
}

@Injectable()
export class GetCardDetailUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    @Inject(MEMORY_ACTIVATION_ELIGIBILITY)
    private readonly eligibility: MemoryActivationEligibility,
  ) {}

  async execute(
    request: GetCardDetailRequest,
  ): Promise<MemoryCardDetailResponse> {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);

    const card = await this.cardRepository.findById(request.cardId);
    if (!card) {
      throw new NotFoundException('Memory card not found');
    }

    if (!hasCardOwnerOrGrantAccess(card, actor, customerIdentityId)) {
      throw new ForbiddenException('Access denied to this memory card');
    }

    const isOwner = card.ownerCustomerIdentityId === customerIdentityId;
    return {
      ...toMemoryCardDetail(card, isOwner),
      activationState: await activationStateOf(card, this.eligibility),
    };
  }
}

@Injectable()
export class GetCardByRingItemIdUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    @Inject(MEMORY_ACTIVATION_ELIGIBILITY)
    private readonly eligibility: MemoryActivationEligibility,
  ) {}

  async execute(
    request: GetCardByRingItemIdRequest,
  ): Promise<MemoryCardDetailResponse> {
    const actor = parseVerifiedActor(request.actor);
    const card = await this.cardRepository.findByRingItemId(request.ringItemId);
    if (!card) {
      throw new NotFoundException(
        `Memory card for ring item ${request.ringItemId} not found`,
      );
    }

    const customerIdentityId =
      actor.kind === 'USER' ? actor.customerIdentityId : undefined;
    const isOwner = Boolean(
      customerIdentityId && card.ownerCustomerIdentityId === customerIdentityId,
    );

    return {
      ...toMemoryCardDetail(card, isOwner),
      activationState: await activationStateOf(card, this.eligibility),
    };
  }
}

import {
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
import type {
  GetCardByRingItemIdRequest,
  GetCardDetailRequest,
  ListMyCardsRequest,
  ListMyCardsResponse,
  MemoryActivationState,
  MemoryCardDetailResponse,
} from '@app/contracts';
import {
  AR_TARGET_SIGNER,
  withArTarget,
  type ArTargetSigner,
} from './ar-target-signer.port';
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
import { MemoryCardTemplateReader } from '../../templates/application/memory-card-template.reader';

/**
 * Operations supplies the activation outcome after handover. A legacy event without a known
 * outcome, or an unavailable Operations connection, leaves the derived state unset.
 */
export async function activationStateOf(
  card: { readonly status: string; readonly ringItemId: string },
  eligibility: MemoryActivationEligibility,
): Promise<MemoryActivationState | undefined> {
  if (card.status === 'ACTIVE') return 'ACTIVE';
  if (card.status !== 'PENDING') return undefined;
  try {
    const handover = await eligibility.getHandoverCompletion(card.ringItemId);
    if (!handover.completed) return 'WAITING_HANDOVER';
    if (handover.memoryActivationOutcome === 'RETRYING') return 'ACTIVATING';
    if (handover.memoryActivationOutcome === 'FAILED') return 'FAILED';
    return undefined;
  } catch {
    return undefined;
  }
}

@Injectable()
export class ListMyCardsUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    private readonly templateReader: MemoryCardTemplateReader,
  ) {}

  async execute(request: ListMyCardsRequest): Promise<ListMyCardsResponse> {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);

    const page = Math.max(1, request.page ?? 1);
    const limit = Math.max(1, Math.min(100, request.limit ?? 20));
    const skip = (page - 1) * limit;

    // Shared cards are linked to a signed-in account (grantee_user_id), so they need a user actor.
    const { items, total } = request.includeShared
      ? await this.cardRepository.listCardsForAccount(
          customerIdentityId,
          requireCustomerActor(actor).userId,
          skip,
          limit,
        )
      : await this.cardRepository.listCardsByOwner(
          customerIdentityId,
          skip,
          limit,
        );

    const now = new Date();
    const templates = await this.templateReader.forCards(
      items.map((card) => card.templateId),
    );
    return {
      items: items.map((card) => ({
        ...toMemoryCardSummary(
          card,
          now,
          card.ownerCustomerIdentityId === customerIdentityId
            ? 'OWNER'
            : 'SHARED',
        ),
        template: card.templateId ? templates.get(card.templateId) : undefined,
      })),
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
    @Inject(AR_TARGET_SIGNER)
    private readonly arTargetSigner: ArTargetSigner,
    private readonly templateReader: MemoryCardTemplateReader,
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
    const [activationState, signed, template] = await Promise.all([
      activationStateOf(card, this.eligibility),
      withArTarget(
        toMemoryCardDetail(card, isOwner),
        card,
        this.arTargetSigner,
      ),
      this.templateReader.forCard(card.templateId),
    ]);
    return { ...signed, activationState, template };
  }
}

@Injectable()
export class GetCardByRingItemIdUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    @Inject(MEMORY_ACTIVATION_ELIGIBILITY)
    private readonly eligibility: MemoryActivationEligibility,
    @Inject(AR_TARGET_SIGNER)
    private readonly arTargetSigner: ArTargetSigner,
    private readonly templateReader: MemoryCardTemplateReader,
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

    const [activationState, signed, template] = await Promise.all([
      activationStateOf(card, this.eligibility),
      withArTarget(
        toMemoryCardDetail(card, isOwner),
        card,
        this.arTargetSigner,
      ),
      this.templateReader.forCard(card.templateId),
    ]);
    return { ...signed, activationState, template };
  }
}

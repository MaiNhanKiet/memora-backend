import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  DuplicateDesignDraftRequest,
  DuplicateDesignDraftResponse,
  GetDesignDraftRequest,
  GetDesignDraftResponse,
} from '@app/contracts';
import { EstimatePriceUseCase } from '../../../pricing/pricing-core/application/estimate-price.use-case';
import {
  buildGemstoneConfigJson,
  extractMaintenancePlan,
  mapCartResponse,
  mapDraftItem,
  parseGemstoneSelections,
} from './cart.mapper';
import {
  CART_REPOSITORY,
  ensureActiveCart,
  type CartRepository,
} from './cart.repository';
import {
  assertDraftOwnership,
  assertShareLinkDraftOwnership,
  priceCartSelections,
  validateCartActor,
} from './cart.validation';

function getDuplicateId(owner: string, sourceId: string, key: string): string {
  const bytes = createHash('sha256')
    .update(
      JSON.stringify([
        'cart-duplicate',
        owner,
        sourceId.toLowerCase(),
        key.toLowerCase(),
      ]),
    )
    .digest();
  bytes[6] = (bytes.readUInt8(6) & 0x0f) | 0x80;
  bytes[8] = (bytes.readUInt8(8) & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

@Injectable()
export class GetDesignDraftUseCase {
  constructor(
    @Inject(CART_REPOSITORY)
    private readonly repository: CartRepository,
  ) {}

  async execute(
    request: GetDesignDraftRequest,
  ): Promise<GetDesignDraftResponse> {
    const actor = validateCartActor(request.actor);
    const draft = await this.repository.findDraftById(request.draftId);

    if (!draft) {
      throw new NotFoundException(`Design draft ${request.draftId} not found`);
    }

    if (request.includeSharePreview) {
      assertShareLinkDraftOwnership(draft, actor);
      if (draft.status === 'REMOVED')
        throw new NotFoundException('Design draft is unavailable');
      return {
        draft: mapDraftItem(draft),
        sanitizedSnapshotJson: JSON.stringify({
          templateCode: draft.variant?.templateCode,
          templateName: draft.variant?.templateName,
          materialName: draft.variant?.materialName,
          glbAssetKey: draft.variant?.glbAssetKey,
          ringSize: draft.targetSize,
          gemstones: parseGemstoneSelections(draft.gemstoneConfigJson).map(
            ({ slotNumber, gemstoneOptionId }) => ({
              slotNumber,
              gemstoneOptionId,
            }),
          ),
        }),
      };
    }
    assertDraftOwnership(draft, actor);

    return {
      draft: mapDraftItem(draft),
    };
  }
}

@Injectable()
export class DuplicateDesignDraftUseCase {
  constructor(
    @Inject(CART_REPOSITORY)
    private readonly repository: CartRepository,
    private readonly estimatePriceUseCase: EstimatePriceUseCase,
  ) {}

  async execute(
    request: DuplicateDesignDraftRequest,
  ): Promise<DuplicateDesignDraftResponse> {
    const actor = validateCartActor(request.actor);
    const sourceDraft = await this.repository.findDraftById(request.draftId);

    if (!sourceDraft) {
      throw new NotFoundException(`Design draft ${request.draftId} not found`);
    }

    assertDraftOwnership(sourceDraft, actor);

    const key = request.idempotencyKey;
    if (key !== undefined && !isUUID(key)) {
      throw new BadRequestException('Idempotency-Key must be a UUID');
    }
    const duplicate = key
      ? {
          id: getDuplicateId(
            actor.userId
              ? 'user:' + actor.userId.toLowerCase()
              : 'guest:' + actor.guestSessionId,
            sourceDraft.id,
            key,
          ),
          source: sourceDraft,
        }
      : undefined;
    if (duplicate) {
      const replay = await this.repository.findDraftById(duplicate.id);
      if (replay) {
        assertDraftOwnership(replay, actor);
        return this.duplicateResponse(replay, actor);
      }
    }

    const currentGemstones = parseGemstoneSelections(
      sourceDraft.gemstoneConfigJson,
    );
    const currentPlan = extractMaintenancePlan(sourceDraft.gemstoneConfigJson);
    const pricing = await priceCartSelections(
      this.repository,
      this.estimatePriceUseCase,
      {
        templateVariantId: sourceDraft.templateVariantId,
        targetSize: sourceDraft.targetSize,
        personalizationPackage: sourceDraft.personalizationPackage || 'NONE',
        maintenancePlan: currentPlan ?? 'NONE',
      },
      currentGemstones,
    );
    const cart = await ensureActiveCart(this.repository, actor);

    const newDraft = await this.repository.createDraft(
      {
        cartId: cart.id,
        ownerUserId: actor.userId,
        guestSessionId: actor.guestSessionId,
        templateVariantId: sourceDraft.templateVariantId,
        targetSize: sourceDraft.targetSize,
        gemstoneConfigJson: buildGemstoneConfigJson(
          currentGemstones,
          currentPlan ?? 'NONE',
          pricing.certifiedPriceVersionIds,
        ),
        personalizationPackage: sourceDraft.personalizationPackage,
        memoryEnabled: sourceDraft.memoryEnabled,
        estimatedPrice: pricing.total,
        currency: pricing.currency,
      },
      duplicate,
    );
    return this.duplicateResponse(newDraft, actor);
  }

  private async duplicateResponse(
    newDraft: Awaited<ReturnType<CartRepository['createDraft']>>,
    actor: ReturnType<typeof validateCartActor>,
  ): Promise<DuplicateDesignDraftResponse> {
    const updatedCart = await this.repository.findActiveCartByActor(actor);
    if (!updatedCart) {
      throw new NotFoundException('Active cart not found');
    }
    const mappedCart = mapCartResponse(updatedCart);

    return {
      draft: mapDraftItem(newDraft),
      itemsCount: mappedCart.itemsCount,
      totalEstimatedPrice: mappedCart.totalEstimatedPrice,
      currency: mappedCart.currency,
    };
  }
}

import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  GemstoneSelectionItem,
  UpdateCartItemRequest,
  UpdateCartItemResponse,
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
  type CartDraftRecord,
  type CartRepository,
} from './cart.repository';
import {
  assertCartMemoryAllowed,
  assertCartRingInStock,
  assertDraftOwnership,
  cartRingStockNeed,
  priceCartSelections,
  validateCartActor,
} from './cart.validation';

@Injectable()
export class UpdateCartItemUseCase {
  constructor(
    @Inject(CART_REPOSITORY)
    private readonly repository: CartRepository,
    private readonly estimatePriceUseCase: EstimatePriceUseCase,
  ) {}

  async execute(
    request: UpdateCartItemRequest,
  ): Promise<UpdateCartItemResponse> {
    const actor = validateCartActor(request.actor);
    const draft = await this.repository.findDraftById(request.draftId);

    if (!draft || draft.status !== 'IN_CART') {
      throw new NotFoundException(`Draft ${request.draftId} not found in cart`);
    }

    assertDraftOwnership(draft, actor);

    const targetSize = request.targetSize ?? draft.targetSize;
    const pkg = request.personalizationPackage ?? draft.personalizationPackage;
    const memoryEnabled = request.memoryEnabled ?? draft.memoryEnabled;
    assertCartMemoryAllowed(pkg, memoryEnabled);

    const selections = request.gemstoneSelectionUpdate
      ? (request.gemstoneSelectionUpdate.items ?? [])
      : parseGemstoneSelections(draft.gemstoneConfigJson);
    const templateVariantId = await this.resolveVariantChange(
      draft,
      request.templateVariantId,
      targetSize,
      selections,
    );
    const currentPlan = extractMaintenancePlan(draft.gemstoneConfigJson);
    const maintenancePlan = request.maintenancePlan ?? currentPlan ?? 'NONE';

    const pricing = await priceCartSelections(
      this.repository,
      this.estimatePriceUseCase,
      {
        templateVariantId,
        targetSize,
        personalizationPackage: pkg,
        maintenancePlan,
      },
      selections,
    );
    if (
      templateVariantId !== draft.templateVariantId ||
      request.gemstoneSelectionUpdate
    ) {
      await assertCartRingInStock(
        this.repository,
        cartRingStockNeed(templateVariantId, selections),
      );
    }

    const updated = await this.repository.updateDraft(
      draft.id,
      {
        ...(templateVariantId !== draft.templateVariantId && {
          templateVariantId,
        }),
        targetSize,
        personalizationPackage: pkg,
        memoryEnabled,
        gemstoneConfigJson: buildGemstoneConfigJson(
          selections,
          maintenancePlan,
          pricing.certifiedPriceVersionIds,
        ),
        estimatedPrice: pricing.total,
        estimatedPriceAt: new Date(),
      },
      actor,
      draft.cartId,
    );

    const updatedCart = await this.repository.findActiveCartByActor(actor);
    if (!updatedCart) {
      throw new NotFoundException('Active cart not found');
    }
    const mappedCart = mapCartResponse(updatedCart);

    return {
      item: mapDraftItem(updated),
      totalEstimatedPrice: mappedCart.totalEstimatedPrice,
      currency: mappedCart.currency,
    };
  }

  /**
   * DESIG-003 material change: switch to another ACTIVE variant of the same template.
   * Nothing is saved when the kept or sent gemstones / size no longer fit; the 409
   * detail lets the customer pick again and resend.
   */
  private async resolveVariantChange(
    draft: CartDraftRecord,
    requested: string | undefined,
    targetSize: number,
    selections: readonly GemstoneSelectionItem[],
  ): Promise<string> {
    if (requested === undefined) return draft.templateVariantId;
    if (!isUUID(requested))
      throw new BadRequestException('templateVariantId must be a UUID');
    const newVariantId = requested.toLowerCase();
    if (newVariantId === draft.templateVariantId.toLowerCase())
      return draft.templateVariantId;
    const inspection = await this.repository.inspectVariantChange({
      currentVariantId: draft.templateVariantId,
      newVariantId,
      selections,
    });
    if (inspection.kind === 'UNAVAILABLE')
      throw new NotFoundException('TEMPLATE_VARIANT_NOT_AVAILABLE');
    if (inspection.kind === 'OTHER_TEMPLATE')
      throw new BadRequestException('TEMPLATE_VARIANT_NOT_IN_TEMPLATE');
    const min = round2(inspection.standardSize - inspection.maxDownDelta);
    const max = round2(inspection.standardSize + inspection.maxUpDelta);
    const delta = targetSize - inspection.standardSize;
    const sizeFits =
      (delta <= 0 || delta <= inspection.maxUpDelta) &&
      (delta >= 0 || -delta <= inspection.maxDownDelta);
    if (!sizeFits || inspection.gemstoneConflicts.length) {
      const detail = {
        templateVariantId: newVariantId,
        ...(!sizeFits && { size: { current: targetSize, min, max } }),
        ...(inspection.gemstoneConflicts.length > 0 && {
          gemstoneSlots: inspection.gemstoneConflicts,
        }),
      };
      throw new ConflictException(
        `VARIANT_CHANGE_CONFLICT:${JSON.stringify(detail)}`,
      );
    }
    return newVariantId;
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

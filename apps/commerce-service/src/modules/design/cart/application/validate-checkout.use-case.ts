import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { GetActiveFeeUseCase } from '../../../pricing/pricing-core/application/pricing-rule.use-cases';
import type {
  CheckoutPriceLine,
  ValidateCheckoutRequest,
  ValidateCheckoutResponse,
} from '@app/contracts';
import { EstimatePriceUseCase } from '../../../pricing/pricing-core/application/estimate-price.use-case';
import {
  extractCertifiedPriceVersionIds,
  extractMaintenancePlan,
  parseGemstoneSelections,
} from './cart.mapper';
import { CART_REPOSITORY, type CartRepository } from './cart.repository';
import {
  cartRingStockNeed,
  priceCartSelections,
  validateCartActor,
} from './cart.validation';
import {
  outOfStockMessage,
  ringShortages,
  stockQueryIds,
  OUT_OF_STOCK,
  type RingStockNeed,
} from '../../../shared/sellable-stock/domain/sellable-stock';

@Injectable()
export class ValidateCheckoutUseCase {
  constructor(
    @Inject(CART_REPOSITORY)
    private readonly repository: CartRepository,
    private readonly estimatePriceUseCase: EstimatePriceUseCase,
    private readonly fees: GetActiveFeeUseCase,
  ) {}

  async execute(
    request: ValidateCheckoutRequest,
  ): Promise<ValidateCheckoutResponse> {
    const actor = validateCartActor(request.actor);
    const cart = await this.repository.findActiveCartByActor(actor);

    if (!cart || cart.drafts.length === 0) {
      throw new BadRequestException('Cart is empty');
    }

    const selectedDraftIds = request.selectedDraftIds || [];
    if (selectedDraftIds.length === 0) {
      throw new BadRequestException('At least one draft must be selected');
    }

    if (selectedDraftIds.length > 2) {
      throw new BadRequestException(
        'A single order can contain at most 2 ring items (single or matching pair)',
      );
    }

    if (new Set(selectedDraftIds).size !== selectedDraftIds.length) {
      throw new BadRequestException('A draft can only be selected once');
    }

    const selectedCertifiedIds = new Set<string>();
    const issues: { draftId: string; code: string; message: string }[] = [];
    let totalEstimatedPrice = 0;
    const priceLines: CheckoutPriceLine[] = [];
    let allNone = true;
    const stockNeeds: { draftId: string; need: RingStockNeed }[] = [];

    for (const draftId of selectedDraftIds) {
      const draft = cart.drafts.find((d) => d.id === draftId);
      if (!draft) {
        issues.push({
          draftId,
          code: 'DRAFT_NOT_IN_CART',
          message: `Draft ${draftId} does not belong to active cart`,
        });
        continue;
      }

      try {
        const gemstoneSelections = parseGemstoneSelections(
          draft.gemstoneConfigJson,
        );
        const certifiedIds = gemstoneSelections.flatMap(
          ({ certifiedGemstoneId }) =>
            certifiedGemstoneId ? [certifiedGemstoneId.toLowerCase()] : [],
        );
        if (certifiedIds.some((id) => selectedCertifiedIds.has(id))) {
          throw new BadRequestException(
            'A certified gemstone cannot be used in two ring items',
          );
        }
        certifiedIds.forEach((id) => selectedCertifiedIds.add(id));
        const pricing = await priceCartSelections(
          this.repository,
          this.estimatePriceUseCase,
          {
            templateVariantId: draft.templateVariantId,
            targetSize: draft.targetSize,
            personalizationPackage: draft.personalizationPackage,
            maintenancePlan: extractMaintenancePlan(draft.gemstoneConfigJson),
          },
          gemstoneSelections,
        );
        const storedPriceIds = extractCertifiedPriceVersionIds(
          draft.gemstoneConfigJson,
        );
        if (
          storedPriceIds.join(',') !==
          pricing.certifiedPriceVersionIds.join(',')
        ) {
          throw new BadRequestException(
            'Certified gemstone price changed. Update your cart item before placing the order',
          );
        }
        stockNeeds.push({
          draftId,
          need: cartRingStockNeed(draft.templateVariantId, gemstoneSelections),
        });
        totalEstimatedPrice += pricing.total;
        if (draft.personalizationPackage !== 'NONE') allNone = false;
        for (const line of pricing.lines) {
          priceLines.push({
            draftId,
            componentType: line.componentType,
            ...(line.description ? { description: line.description } : {}),
            quantity: 1,
            unitAmount: line.amount,
            lineAmount: line.amount,
          });
        }
        if (Number(pricing.total.toFixed(2)) !== draft.estimatedPrice) {
          issues.push({
            draftId,
            code: 'PRICE_CHANGED',
            message: 'Update your cart item before placing the order',
          });
        }
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Validation failed';
        issues.push({
          draftId,
          code: 'REPRICING_FAILED',
          message,
        });
      }
    }

    // Customer stock check (cart-stock-check S2a): rings in this checkout share the stock.
    if (stockNeeds.length) {
      const needs = stockNeeds.map(({ need }) => need);
      const stock = await this.repository.findSellableStock(
        stockQueryIds(needs),
      );
      ringShortages(stock, needs).forEach((shortage, index) => {
        if (shortage)
          issues.push({
            draftId: stockNeeds[index].draftId,
            code: OUT_OF_STOCK,
            message: outOfStockMessage(shortage),
          });
      });
    }

    // Pricing rules (Kiệt, 2026-12-11): home delivery is priced by the ACTIVE DELIVERY_FEE rule
    // of STORE_AREA (409 PRICING_RULE_MISSING when none). finalTotal assumes home delivery; a
    // Store pickup order is quoted without it (finalTotal - deliveryAmount).
    const { amount: deliveryAmount } = await this.fees.execute({
      ruleType: 'DELIVERY_FEE',
      scope: 'STORE_AREA',
    });
    return {
      isValid: issues.length === 0,
      totalEstimatedPrice,
      currency: 'VND',
      issues,
      priceLines: [
        ...priceLines,
        {
          draftId: '',
          componentType: 'DELIVERY_FEE',
          quantity: 1,
          unitAmount: deliveryAmount,
          lineAmount: deliveryAmount,
        },
      ],
      deliveryAmount,
      finalTotal: Number((totalEstimatedPrice + deliveryAmount).toFixed(2)),
      autoFinalQuoteEligible: allNone && issues.length === 0,
    };
  }
}

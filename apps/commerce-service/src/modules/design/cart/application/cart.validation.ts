import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { parseVerifiedActor, type ParsedVerifiedActor } from '@app/common';
import type {
  EstimatePriceRequest,
  GemstoneSelectionItem,
  VerifiedActor,
} from '@app/contracts';
import type { EstimatePriceUseCase } from '../../../pricing/pricing-core/application/estimate-price.use-case';
import {
  outOfStockMessage,
  ringShortage,
  stockQueryIds,
  type RingStockNeed,
} from '../../../shared/sellable-stock/domain/sellable-stock';
import type {
  CartActor,
  CartDraftRecord,
  CartRepository,
} from './cart.repository';

export function assertCartMemoryAllowed(
  personalizationPackage: string,
  memoryEnabled: boolean,
): void {
  if (memoryEnabled && personalizationPackage === 'NONE') {
    throw new BadRequestException(
      'Digital Memory requires a personalized ring',
    );
  }
}

export interface CheckoutLineAmount {
  componentType: string;
  description?: string;
  amount: number;
}

export async function priceCartSelections(
  repository: CartRepository,
  estimatePrice: EstimatePriceUseCase,
  request: Omit<EstimatePriceRequest, 'gemstoneOptionIds'>,
  selections: readonly GemstoneSelectionItem[],
): Promise<{
  total: number;
  currency: string;
  certifiedPriceVersionIds: string[];
  lines: CheckoutLineAmount[];
}> {
  const validated = await repository.validateGemstoneSelections(
    request.templateVariantId,
    selections,
  );
  const base = await estimatePrice.execute({
    ...request,
    gemstoneOptionIds: validated
      .filter(({ certifiedGemstoneId }) => !certifiedGemstoneId)
      .map(({ optionId }) => optionId),
  });
  const { breakdown } = base;
  const lines: CheckoutLineAmount[] = [
    { componentType: 'RING_BLANK', amount: breakdown.baseBlankPrice },
    ...base.gemstoneLineItems.map(({ price }) => ({
      componentType: 'GEMSTONE',
      amount: price,
    })),
    ...validated.flatMap((selection) =>
      selection.certifiedGemstoneId
        ? [{ componentType: 'GEMSTONE', amount: selection.certifiedPrice }]
        : [],
    ),
    ...(breakdown.resizeFee > 0
      ? [{ componentType: 'RESIZE', amount: breakdown.resizeFee }]
      : []),
    ...(breakdown.personalizationFee > 0
      ? [
          {
            componentType: 'PERSONALIZATION',
            amount: breakdown.personalizationFee,
          },
        ]
      : []),
    ...((breakdown.maintenancePlanFee ?? 0) > 0
      ? [
          {
            componentType: 'MAINTENANCE_PLAN',
            description: request.maintenancePlan,
            amount: breakdown.maintenancePlanFee ?? 0,
          },
        ]
      : []),
  ];
  return {
    lines,
    total: validated.reduce(
      (total, selection) =>
        total + (selection.certifiedGemstoneId ? selection.certifiedPrice : 0),
      base.estimatedTotal,
    ),
    currency: base.currency,
    certifiedPriceVersionIds: validated.flatMap((selection) =>
      selection.certifiedGemstoneId ? [selection.priceVersionId] : [],
    ),
  };
}

/** One cart ring's stock need: its blank plus one unit per ordinary (non-certified) stone. */
export function cartRingStockNeed(
  templateVariantId: string,
  selections: readonly GemstoneSelectionItem[],
): RingStockNeed {
  return {
    templateVariantId,
    ordinaryGemstoneOptionIds: selections.flatMap((selection) =>
      selection.certifiedGemstoneId ? [] : [selection.gemstoneOptionId],
    ),
  };
}

/** Customer cart stock check (cart-stock-check S2b): 409 OUT_OF_STOCK:<json> when short. */
export async function assertCartRingInStock(
  repository: CartRepository,
  need: RingStockNeed,
): Promise<void> {
  const stock = await repository.findSellableStock(stockQueryIds([need]));
  const shortage = ringShortage(stock, need);
  if (shortage) throw new ConflictException(outOfStockMessage(shortage));
}

export function validateCartActor(actor?: VerifiedActor): CartActor {
  const parsed: ParsedVerifiedActor = parseVerifiedActor(actor);
  if (parsed.kind === 'USER') {
    return { userId: parsed.userId };
  }
  if (parsed.kind === 'GUEST_SESSION') {
    return { guestSessionId: parsed.guestSessionId };
  }
  throw new BadRequestException('Unsupported actor kind for cart operations');
}

export function assertDraftOwnership(
  draft: CartDraftRecord,
  actor: CartActor,
): void {
  const ownsCart =
    (actor.userId && actor.userId === draft.cartOwnerUserId) ||
    (actor.guestSessionId && actor.guestSessionId === draft.cartGuestSessionId);
  if (!ownsCart) {
    throw new ForbiddenException(
      'You do not have permission to manage this cart item',
    );
  }
  if (
    draft.status !== 'IN_CART' ||
    draft.cartStatus !== 'ACTIVE' ||
    (draft.cartExpiresAt && draft.cartExpiresAt.getTime() <= Date.now())
  ) {
    throw new ConflictException('The cart item is no longer in an active cart');
  }
}

export function assertShareLinkDraftOwnership(
  draft: CartDraftRecord,
  actor: CartActor,
): void {
  const ownsUserDraft =
    actor.userId && draft.ownerUserId === actor.userId && !draft.guestSessionId;
  const ownsGuestDraft =
    actor.guestSessionId &&
    draft.guestSessionId === actor.guestSessionId &&
    !draft.ownerUserId;

  if (!ownsUserDraft && !ownsGuestDraft) {
    throw new ForbiddenException('You do not own this design draft');
  }
}

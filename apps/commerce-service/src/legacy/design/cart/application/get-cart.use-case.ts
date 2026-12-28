import { Inject, Injectable } from '@nestjs/common';
import type { GetCartRequest, GetCartResponse } from '@app/contracts';
import { mapCartResponse, parseGemstoneSelections } from './cart.mapper';
import {
  coverRingNeeds,
  stockQueryIds,
} from '../../../shared/sellable-stock/domain/sellable-stock';
import {
  CART_REPOSITORY,
  ensureActiveCart,
  type CartRepository,
} from './cart.repository';
import { cartRingStockNeed, validateCartActor } from './cart.validation';

@Injectable()
export class GetCartUseCase {
  constructor(
    @Inject(CART_REPOSITORY)
    private readonly repository: CartRepository,
  ) {}

  async execute(request: GetCartRequest): Promise<GetCartResponse> {
    const actor = validateCartActor(request.actor);
    const cart = await ensureActiveCart(this.repository, actor);
    // One batched lookup; each draft is judged on its own, not cumulatively.
    const needs = cart.drafts.map((draft) =>
      cartRingStockNeed(
        draft.templateVariantId,
        parseGemstoneSelections(draft.gemstoneConfigJson),
      ),
    );
    const stock = await this.repository.findSellableStock(stockQueryIds(needs));
    const inStockByDraftId = new Map<string, boolean>();
    cart.drafts.forEach((draft, index) => {
      const [covered] = coverRingNeeds(stock, [needs[index]]);
      inStockByDraftId.set(draft.id, covered);
    });
    return mapCartResponse(cart, inStockByDraftId);
  }
}

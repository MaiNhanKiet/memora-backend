import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';
import {
  CART_REASONS,
  DESIGN_REASONS,
  ORDER_LIMITS,
  QUOTE_REASONS,
  type OrderBuyNow,
  type OrderPreviewRequest,
} from '@app/contracts';
import type { CartLine } from '../../../shared/cart-rings/cart-line';
import { readChosenRing } from '../../../shared/cart-rings/read-chosen-ring';
import { refusal } from '../../shared/application/order-errors';
import type { BuyNow } from '../domain/new-order';
import {
  CHECKOUT_REPOSITORY,
  type CheckoutRepository,
} from './checkout.repository';

export interface ChosenLines {
  readonly lines: readonly CartLine[];
  /** Absent: they are in the cart. */
  readonly buyNow?: BuyNow;
}

/** The rings a customer wants to order: some of the cart, or one without it. */
@Injectable()
export class ChosenLinesReader {
  constructor(
    @Inject(CHECKOUT_REPOSITORY) private readonly checkout: CheckoutRepository,
  ) {}

  async read(
    customerId: string,
    { itemIds = [], buyNow }: Pick<OrderPreviewRequest, 'itemIds' | 'buyNow'>,
    now: Date,
  ): Promise<ChosenLines> {
    // `null` is what an absent optional message can be on the wire.
    if (!buyNow) return { lines: await this.ofCart(customerId, itemIds) };
    if (itemIds.length > 0) {
      throw new BadRequestException('Exactly one of item ids and buy now');
    }
    const { ring, designId, quoteId } = readBuyNow(buyNow);
    if (quoteId) return this.quoted(customerId, quoteId);
    if (designId) return this.designed(customerId, designId);
    const line = {
      ...readChosenRing(ring),
      id: randomUUID(),
      quantity: 1,
      createdAt: now,
      updatedAt: now,
    };
    return { lines: [line], buyNow: { kind: 'RING', line } };
  }

  private async ofCart(
    customerId: string,
    itemIds: readonly string[],
  ): Promise<CartLine[]> {
    const ids = readItemIds(itemIds);
    const cart = await this.checkout.cart(customerId);
    return ids.map((id) => {
      const line = cart.find((item) => item.id === id);
      if (!line) throw new NotFoundException(CART_REASONS.ITEM_NOT_FOUND);
      return line;
    });
  }

  private async designed(
    customerId: string,
    designId: string,
  ): Promise<ChosenLines> {
    const design = await this.checkout.findDesign(customerId, designId);
    if (!design) throw new NotFoundException(DESIGN_REASONS.NOT_FOUND);
    if (design.status === 'ORDERED') throw refusal(DESIGN_REASONS.ORDERED);
    if (!design.line) {
      throw new PreconditionFailedException(CART_REASONS.QUOTE_REQUIRED);
    }
    return {
      lines: [{ ...design.line, quantity: 1 }],
      buyNow: { kind: 'DESIGN' },
    };
  }

  private async quoted(
    customerId: string,
    quoteId: string,
  ): Promise<ChosenLines> {
    const quoted = await this.checkout.findQuoted(customerId, quoteId);
    if (!quoted) throw new NotFoundException(QUOTE_REASONS.NOT_FOUND);
    const { line, designStatus } = quoted;
    if (designStatus === 'ORDERED') throw refusal(DESIGN_REASONS.ORDERED);
    const { status } = line.quote;
    if (status === 'REJECTED' || status === 'CANCELLED') {
      throw refusal(QUOTE_REASONS.NOT_OPEN);
    }
    return { lines: [line], buyNow: { kind: 'QUOTE', quoteId } };
  }
}

function readBuyNow(buyNow: OrderBuyNow) {
  const ring = buyNow.ring ?? undefined;
  const designId = buyNow.designId?.toLowerCase();
  const quoteId = buyNow.quoteId?.toLowerCase();
  const ids = [designId, quoteId].filter((id) => id !== undefined);
  if ([ring, ...ids].filter(Boolean).length !== 1 || !ids.every(isId)) {
    throw new BadRequestException('Exactly one of ring, design and quote');
  }
  return { ring, designId, quoteId };
}

function readItemIds(itemIds: readonly string[]): string[] {
  const unique = [...new Set(itemIds.map((id) => id.toLowerCase()))];
  if (
    unique.length === 0 ||
    unique.length > ORDER_LIMITS.ITEMS ||
    !unique.every(isId)
  ) {
    throw new BadRequestException('Invalid item ids');
  }
  return unique;
}

function isId(id: string): boolean {
  return isUUID(id);
}

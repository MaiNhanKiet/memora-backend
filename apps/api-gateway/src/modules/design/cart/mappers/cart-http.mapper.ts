import { toSafeInt64 } from '@app/common';
import type { Cart, CartItem, CartRing } from '@app/contracts';
import { toFileDto } from '../../../catalog/shared/mappers/catalog-http.mapper';
import { toPriceEstimateLineDto } from '../../../pricing/estimates/mappers/price-estimate-http.mapper';
import type { UpdateCartItemBodyDto } from '../dto/cart.request.dto';
import type { CartDto, CartItemDto } from '../dto/cart.response.dto';

export function toCartRing({
  ringVariantId,
  stones,
}: UpdateCartItemBodyDto): CartRing | undefined {
  // The DTO accepts both or neither.
  return ringVariantId === undefined ? undefined : { ringVariantId, stones };
}

export function toCartDto(cart: Cart): CartDto {
  return {
    items: (cart.items ?? []).map(toCartItemDto),
    totalVnd: toSafeInt64(cart.totalVnd),
    canCheckout: cart.canCheckout ?? false,
    pricedAt: cart.pricedAt,
  };
}

function toCartItemDto(item: CartItem): CartItemDto {
  return {
    itemId: item.itemId,
    ringVariantId: item.ringVariantId,
    sku: item.sku,
    templateId: item.templateId,
    templateName: item.templateName,
    materialName: item.materialName,
    ringSizeCode: item.ringSizeCode,
    innerDiameterMm: item.innerDiameterMm,
    coverImage: item.coverImage ? toFileDto(item.coverImage) : null,
    stones: (item.stones ?? []).map((stone) => ({
      positionCode: stone.positionCode,
      gemstoneId: stone.gemstoneId,
      quantity: stone.quantity,
      sku: stone.sku ?? null,
      name: stone.name ?? null,
    })),
    quantity: item.quantity,
    unitPriceVnd: toPrice(item.unitPriceVnd),
    subtotalVnd: toPrice(item.subtotalVnd),
    priceLines: (item.priceLines ?? []).map(toPriceEstimateLineDto),
    issues: (item.issues ?? []).map(({ code, message, field }) => ({
      code,
      message,
      field: field ?? null,
    })),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function toPrice(amount: string | undefined): number | null {
  return amount === undefined ? null : toSafeInt64(amount);
}

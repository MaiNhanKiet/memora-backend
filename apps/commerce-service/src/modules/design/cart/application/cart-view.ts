import type { Cart, CartItem } from '@app/contracts';
import type { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { toWireEngraving } from '../../shared/application/wire-parts';
import type { CheckedLine } from '../domain/check-lines';
import type { CartCatalog } from './cart-market.port';

export function toCart(
  checked: readonly CheckedLine[],
  catalog: CartCatalog,
  links: AssetLinks,
): Cart {
  let totalVnd = 0n;
  for (const { line, price, issues } of checked) {
    if (price && issues.length === 0) {
      totalVnd += price.unitVnd * BigInt(line.quantity);
    }
  }
  return {
    items: checked.map((item) => toItem(item, catalog, links)),
    totalVnd: totalVnd.toString(),
    canCheckout:
      checked.length > 0 && checked.every(({ issues }) => issues.length === 0),
    pricedAt: catalog.at.toISOString(),
  };
}

function toItem(
  { line, price, issues }: CheckedLine,
  { variants, gemstones, sources, covers }: CartCatalog,
  links: AssetLinks,
): CartItem {
  // A blank of a cart is never deleted: `ring_designs` refers to it. A guest cart may outlive one.
  const variant = variants.get(line.ringVariantId);
  const cover = variant && covers.get(variant.templateId);
  return {
    itemId: line.id,
    ringVariantId: line.ringVariantId,
    sku: variant?.sku ?? '',
    templateId: variant?.templateId ?? '',
    templateName: variant?.templateName ?? '',
    materialName: variant?.materialName ?? '',
    ringSizeCode: variant?.ringSizeCode ?? '',
    innerDiameterMm: variant?.innerDiameterMm ?? 0,
    coverImage: cover === undefined ? undefined : links.to(cover),
    stones: line.stones.map((stone) => {
      const gemstone = gemstones.get(stone.gemstoneId);
      return { ...stone, sku: gemstone?.sku, name: gemstone?.name };
    }),
    quantity: line.quantity,
    unitPriceVnd: price?.unitVnd.toString(),
    subtotalVnd: price && (price.unitVnd * BigInt(line.quantity)).toString(),
    priceLines: price && [...price.lines],
    issues: [...issues],
    createdAt: line.createdAt.toISOString(),
    updatedAt: line.updatedAt.toISOString(),
    designType: 'PRESET',
    designName: line.name,
    engravings: line.engravings?.map((engraving) =>
      toWireEngraving(engraving, sources),
    ),
    memoryEnabled: line.memoryEnabled ?? false,
  };
}

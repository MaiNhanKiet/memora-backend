import type { Cart, CartItem } from '@app/contracts';
import type { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { toWireEngraving } from '../../shared/application/wire-parts';
import type { CheckedLine } from '../../../shared/cart-rings/check-lines';
import type { CartCatalog } from '../../../shared/cart-rings/cart-market.port';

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
  catalog: CartCatalog,
  links: AssetLinks,
): CartItem {
  const { variants, gemstones, sources, covers } = catalog;
  const custom = line.designType === 'CUSTOM' ? line : undefined;
  // A blank of a cart is never deleted: `ring_designs` refers to it. A guest cart may outlive one.
  // A Custom ring may have none.
  const { ringVariantId = '' } = line;
  const variant = variants.get(ringVariantId);
  const cover = variant && covers.get(variant.templateId);
  const material = catalog.materialNames.get(custom?.materialId ?? '');
  const ringSize = catalog.ringSizes.get(custom?.ringSizeId ?? '');
  return {
    itemId: line.id,
    ringVariantId,
    sku: variant?.sku ?? '',
    templateId: variant?.templateId ?? '',
    templateName: variant?.templateName ?? '',
    materialName: material ?? variant?.materialName ?? '',
    ringSizeCode: ringSize?.code ?? variant?.ringSizeCode ?? '',
    innerDiameterMm: ringSize?.innerDiameterMm ?? variant?.innerDiameterMm ?? 0,
    coverImage: cover === undefined ? undefined : links.to(cover),
    stones: line.stones.map(({ positionCode, gemstoneId, quantity }) => {
      const gemstone = gemstones.get(gemstoneId);
      const { sku, name } = gemstone ?? {};
      return { positionCode, gemstoneId, quantity, sku, name };
    }),
    quantity: line.quantity,
    unitPriceVnd: price?.unitVnd.toString(),
    subtotalVnd: price && (price.unitVnd * BigInt(line.quantity)).toString(),
    priceLines: price && [...price.lines],
    issues: [...issues],
    createdAt: line.createdAt.toISOString(),
    updatedAt: line.updatedAt.toISOString(),
    designType: line.designType ?? 'PRESET',
    designName: line.name,
    engravings: line.engravings?.map((engraving) =>
      toWireEngraving(engraving, sources),
    ),
    memoryEnabled: line.memoryEnabled ?? false,
    quote: custom?.quote && {
      quoteId: custom.quote.id,
      quoteCode: custom.quote.code,
      validUntil: custom.quote.validUntil.toISOString(),
    },
  };
}

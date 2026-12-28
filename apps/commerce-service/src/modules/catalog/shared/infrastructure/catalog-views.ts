import type {
  CatalogGemstone,
  CatalogGemstoneType,
  CatalogMaterial,
  CatalogMaterialRef,
  CatalogRingSize,
  CatalogRowState,
  GemstoneOrigin,
} from '@app/contracts';
import type {
  gemstone_types,
  gemstones,
  materials,
  ring_sizes,
} from '../../../../../generated/prisma/client';
import type { PriceBook } from '../../../shared/price-book/price-book';
import type { AvailableStock } from '../../../shared/stock-levels/available-stock';
import type { AssetLinks } from '../../../shared/experience-grpc/asset-links';

/** Who reads: a customer never sees the state or a quantity. */
export type Audience = 'PUBLIC' | 'ADMIN';

export function toRowState(row: {
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}): CatalogRowState {
  return {
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function toMaterialRef(row: materials): CatalogMaterialRef {
  return {
    materialId: row.id,
    code: row.code,
    name: row.name,
    renderColorHex: row.render_color_hex,
  };
}

export function toMaterial(
  row: materials,
  prices: PriceBook,
  audience: Audience,
): CatalogMaterial {
  return {
    ...toMaterialRef(row),
    displayInfoJson: JSON.stringify(row.display_info),
    pricePerGramVnd: prices.materialPerGram(row.id)?.amountVnd.toString(),
    ...(audience === 'ADMIN' && { state: toRowState(row) }),
  };
}

export function toRingSize(row: ring_sizes): CatalogRingSize {
  return {
    ringSizeId: row.id,
    code: row.code,
    innerDiameterMm: row.inner_diameter_mm.toNumber(),
  };
}

export function toGemstoneType(
  row: gemstone_types,
  audience: Audience,
): CatalogGemstoneType {
  return {
    code: row.code,
    name: row.name,
    displayInfoJson: JSON.stringify(row.display_info),
    ...(audience === 'ADMIN' && { state: toRowState(row) }),
  };
}

export function toGemstone(
  row: gemstones,
  market: { prices: PriceBook; stock: AvailableStock },
  links: AssetLinks,
  audience: Audience,
): CatalogGemstone {
  const available = market.stock.gemstones.get(row.id) ?? 0;
  return {
    gemstoneId: row.id,
    sku: row.sku,
    name: row.name,
    gemstoneType: row.gemstone_type,
    origin: row.origin as GemstoneOrigin,
    shape: row.shape,
    lengthMm: row.length_mm.toNumber(),
    widthMm: row.width_mm.toNumber(),
    heightMm: row.height_mm.toNumber(),
    color: row.color,
    ...(row.glb_asset_id && { glb: links.to(row.glb_asset_id) }),
    unitPriceVnd: market.prices.gemstone(row.id)?.amountVnd.toString(),
    inStock: available > 0,
    ...(audience === 'ADMIN' && {
      state: toRowState(row),
      quantityAvailable: available,
    }),
  };
}

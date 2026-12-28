import type {
  PriceItemCreateRequest,
  PricedEngravingType,
  PriceType,
} from '@app/contracts';

/** The one reference of an item. `column` is the field of the request that carries it. */
export type PriceTargetKey =
  | { readonly column: PriceTargetIdColumn; readonly value: string }
  | { readonly column: 'engravingType'; readonly value: PricedEngravingType };

export type PriceTargetIdColumn =
  'materialId' | 'ringTemplateId' | 'ringVariantId' | 'gemstoneId';

const TARGET_COLUMN = {
  MATERIAL_PER_GRAM: 'materialId',
  TEMPLATE_LABOR_FEE: 'ringTemplateId',
  VARIANT_LABOR_FEE: 'ringVariantId',
  GEMSTONE_UNIT: 'gemstoneId',
  ENGRAVING_FEE: 'engravingType',
} as const satisfies Record<PriceType, PriceTargetKey['column']>;

/** The reference `priceType` needs, or `null` when it is missing or another one is sent too (PRI-03). */
export function priceTargetKey(
  request: Pick<PriceItemCreateRequest, 'priceType' | PriceTargetKey['column']>,
): PriceTargetKey | null {
  const wanted = TARGET_COLUMN[request.priceType];
  const sent = Object.values(TARGET_COLUMN).filter((column) => request[column]);
  if (sent.length !== 1 || sent[0] !== wanted) return null;
  return { column: wanted, value: request[wanted] } as PriceTargetKey;
}

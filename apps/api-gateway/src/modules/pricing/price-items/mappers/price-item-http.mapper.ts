import { toSafeInt64 } from '@app/common';
import type {
  PriceItem,
  PricePeriod,
  PriceType,
  PriceVersion,
} from '@app/contracts';
import type {
  PriceItemDto,
  PricePeriodDto,
  PriceUnit,
  PriceVersionDto,
} from '../dto/price-item.dto';

const UNIT_OF: Readonly<Record<PriceType, PriceUnit>> = {
  MATERIAL_PER_GRAM: 'VND_PER_GRAM',
  TEMPLATE_LABOR_FEE: 'VND_PER_RING',
  VARIANT_LABOR_FEE: 'VND_PER_RING',
  GEMSTONE_UNIT: 'VND_PER_STONE',
  ENGRAVING_FEE: 'VND_PER_ENGRAVING',
};

export function toPriceItemDto(item: PriceItem): PriceItemDto {
  const { type, id, code, name } = item.target;
  return {
    priceItemId: item.priceItemId,
    priceType: item.priceType,
    target: { type, id, code, name },
    unit: UNIT_OF[item.priceType],
    isActive: item.isActive ?? false,
    currentPrice: item.currentPrice ? toPeriodDto(item.currentPrice) : null,
    nextPrice: item.nextPrice ? toPeriodDto(item.nextPrice) : null,
  };
}

export function toPriceVersionDto(version: PriceVersion): PriceVersionDto {
  const { userId, fullName } = version.createdBy;
  return {
    ...toPeriodDto(version),
    priceItemId: version.priceItemId,
    state: version.state,
    createdBy: { userId, fullName },
    createdAt: version.createdAt,
  };
}

function toPeriodDto(period: PricePeriod): PricePeriodDto {
  return {
    priceVersionId: period.priceVersionId,
    amountVnd: toSafeInt64(period.amountVnd),
    effectiveFrom: period.effectiveFrom,
    effectiveTo: period.effectiveTo ?? null,
  };
}

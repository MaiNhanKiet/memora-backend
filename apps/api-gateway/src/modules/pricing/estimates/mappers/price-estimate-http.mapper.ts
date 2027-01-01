import { toSafeInt64 } from '@app/common';
import type { PriceEstimate, PriceEstimateLine } from '@app/contracts';
import type {
  PriceEstimateDto,
  PriceEstimateLineDto,
} from '../dto/price-estimate.dto';

export function toPriceEstimateDto(estimate: PriceEstimate): PriceEstimateDto {
  return {
    ringVariantId: estimate.ringVariantId,
    pricedAt: estimate.pricedAt,
    lines: (estimate.lines ?? []).map(toPriceEstimateLineDto),
    totalVnd: toSafeInt64(estimate.totalVnd),
  };
}

export function toPriceEstimateLineDto(
  line: PriceEstimateLine,
): PriceEstimateLineDto {
  return {
    kind: line.kind,
    label: line.label,
    priceVersionId: line.priceVersionId,
    quantity: line.quantity,
    unit: line.unit,
    unitPriceVnd: toSafeInt64(line.unitPriceVnd),
    subtotalVnd: toSafeInt64(line.subtotalVnd),
    gemstoneId: line.gemstoneId,
    engravingType: line.engravingType,
    positionCodes: line.positionCodes?.length ? line.positionCodes : undefined,
  };
}

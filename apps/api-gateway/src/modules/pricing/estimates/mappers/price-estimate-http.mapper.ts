import { toSafeInt64 } from '@app/common';
import type { PriceEstimate } from '@app/contracts';
import type { PriceEstimateDto } from '../dto/price-estimate.dto';

export function toPriceEstimateDto(estimate: PriceEstimate): PriceEstimateDto {
  return {
    ringVariantId: estimate.ringVariantId,
    pricedAt: estimate.pricedAt,
    lines: (estimate.lines ?? []).map((line) => ({
      kind: line.kind,
      label: line.label,
      priceVersionId: line.priceVersionId,
      quantity: line.quantity,
      unit: line.unit,
      unitPriceVnd: toSafeInt64(line.unitPriceVnd),
      subtotalVnd: toSafeInt64(line.subtotalVnd),
      gemstoneId: line.gemstoneId,
      engravingType: line.engravingType,
      positionCodes: line.positionCodes?.length
        ? line.positionCodes
        : undefined,
    })),
    totalVnd: toSafeInt64(estimate.totalVnd),
  };
}

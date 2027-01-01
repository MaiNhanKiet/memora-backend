import { toSafeInt64 } from '@app/common';
import type {
  MissingPart,
  MissingRingPart,
  OrderShortage,
  SubstituteStone,
} from '@app/contracts';
import { toFileDto } from '../../../catalog/shared/mappers/catalog-http.mapper';
import type {
  AdminOrderShortageDto,
  MissingPartDto,
  MissingRingPartDto,
  OrderShortageDto,
  SubstituteStoneDto,
} from '../dto/shortages.response.dto';

export function toOrderShortageDto(shortage: OrderShortage): OrderShortageDto {
  return {
    ...toStateDto(shortage),
    kind: shortage.kind,
    name: shortage.name,
    choices: shortage.choices ?? [],
  };
}

export function toAdminOrderShortageDto(
  shortage: OrderShortage,
): AdminOrderShortageDto {
  return {
    ...toOrderShortageDto(shortage),
    missingQuantity: shortage.missingQuantity ?? 0,
  };
}

export function toMissingPartDto(part: MissingPart): MissingPartDto {
  return {
    kind: part.kind,
    ringVariantId: part.ringVariantId ?? null,
    gemstoneId: part.gemstoneId ?? null,
    sku: part.sku,
    name: part.name,
    totalMissing: part.totalMissing,
    shortages: (part.shortages ?? []).map(toMissingRingPartDto),
  };
}

export function toMissingRingPartDto(
  shortage: MissingRingPart,
): MissingRingPartDto {
  return {
    ...toStateDto(shortage),
    orderId: shortage.orderId,
    orderCode: shortage.orderCode,
    missingQuantity: shortage.missingQuantity,
    depositPaidAt: shortage.depositPaidAt,
    chosenAt: shortage.chosenAt ?? null,
    claimId: shortage.claimId ?? null,
    claimCode: shortage.claimCode ?? null,
  };
}

export function toSubstituteStoneDto(
  stone: SubstituteStone,
): SubstituteStoneDto {
  return {
    gemstoneId: stone.gemstoneId,
    sku: stone.sku,
    name: stone.name,
    gemstoneType: stone.gemstoneType,
    origin: stone.origin,
    shape: stone.shape,
    lengthMm: stone.lengthMm,
    widthMm: stone.widthMm,
    color: stone.color,
    model: stone.model ? toFileDto(stone.model) : null,
    // 0 is not on the wire.
    priceDifferenceVnd: toSafeInt64(stone.priceDifferenceVnd ?? '0'),
    ringPriceVnd: toSafeInt64(stone.ringPriceVnd),
  };
}

function toStateDto(shortage: OrderShortage | MissingRingPart) {
  return {
    shortageId: shortage.shortageId,
    ringItemId: shortage.ringItemId,
    itemNo: shortage.itemNo,
    positionCode: shortage.positionCode ?? null,
    expectedAt: shortage.expectedAt ?? null,
    unavailable: shortage.unavailable ?? false,
    managerNote: shortage.managerNote ?? null,
    customerChoice: shortage.customerChoice ?? null,
    createdAt: shortage.createdAt,
  };
}

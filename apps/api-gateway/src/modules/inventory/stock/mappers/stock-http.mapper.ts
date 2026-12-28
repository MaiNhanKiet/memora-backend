import { toSafeInt64 } from '@app/common';
import type { StockLot, StockMovement } from '@app/contracts';
import type { StockLotDto, StockMovementDto } from '../dto/stock.dto';

export function toStockLotDto(lot: StockLot): StockLotDto {
  return {
    lotId: lot.lotId,
    lotCode: lot.lotCode,
    kind: lot.kind,
    ringVariantId: lot.ringVariantId,
    gemstoneId: lot.gemstoneId,
    sku: lot.sku,
    name: lot.name,
    quantityOnHand: lot.quantityOnHand ?? 0,
    quantityReserved: lot.quantityReserved ?? 0,
    quantityAvailable: lot.quantityAvailable ?? 0,
    unitCostVnd:
      lot.unitCostVnd === undefined ? null : toSafeInt64(lot.unitCostVnd),
    supplierName: lot.supplierName ?? null,
    status: lot.status,
    receivedAt: lot.receivedAt,
    updatedAt: lot.updatedAt,
  };
}

export function toStockMovementDto(movement: StockMovement): StockMovementDto {
  const { userId, fullName } = movement.performedBy;
  return {
    movementId: movement.movementId,
    lotId: movement.lotId,
    lotCode: movement.lotCode,
    sku: movement.sku,
    movementType: movement.movementType,
    quantityChange: movement.quantityChange,
    reason: movement.reason ?? null,
    performedBy: { userId, fullName },
    createdAt: movement.createdAt,
  };
}

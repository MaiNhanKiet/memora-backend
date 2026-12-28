import type { RingStock } from '@app/contracts';
import type { RingStockDto } from '../dto/allocations.dto';

export function toRingStockDto(part: RingStock): RingStockDto {
  return {
    ringItemComponentId: part.ringItemComponentId,
    ringItemId: part.ringItemId,
    orderId: part.orderId,
    sku: part.sku,
    name: part.name,
    positionCode: part.positionCode ?? null,
    quantity: part.quantity,
    quantityMissing: part.quantityMissing ?? 0,
    allocations: (part.allocations ?? []).map((allocation) => ({
      allocationId: allocation.allocationId,
      lotId: allocation.lotId,
      lotCode: allocation.lotCode,
      quantity: allocation.quantity,
      status: allocation.status,
    })),
  };
}

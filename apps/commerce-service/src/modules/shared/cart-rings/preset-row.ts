import type { DesignStatus } from '@app/contracts';
import type { Prisma } from '../../../../generated/prisma/client';
import { toStoredConfig } from '../ring-designs/design-config-json';
import type { PresetLine } from './cart-line';

export function toPresetConfig(line: PresetLine): Prisma.InputJsonObject {
  return toStoredConfig({
    changes: {},
    stones: line.stones.map((stone) => ({ ...stone, placements: [] })),
    engravings: line.engravings ?? [],
    memoryEnabled: line.memoryEnabled ?? false,
  });
}

/** A ring from the shop as a new row of `design.ring_designs`. */
export function toPresetRow(
  customerId: string,
  line: PresetLine,
  status: DesignStatus,
): Prisma.ring_designsUncheckedCreateInput {
  return {
    design_type: 'PRESET',
    status,
    id: line.id,
    customer_id: customerId,
    ring_variant_id: line.ringVariantId,
    design_config: toPresetConfig(line),
    quantity: line.quantity,
    created_at: line.createdAt,
    updated_at: line.updatedAt,
  };
}

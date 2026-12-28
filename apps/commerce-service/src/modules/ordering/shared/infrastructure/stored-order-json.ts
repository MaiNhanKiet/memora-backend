import type { DesignType } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import type { DeliveryPoint, OrderedDesign } from '../domain/stored-order';

/** `ring_items.design_snapshot` with its stored keys (Ordering document, 6.2). */
export interface StoredSnapshot {
  /** Given back to the cart when the order is cancelled before the deposit. */
  design_id: string;
  design_type: DesignType;
  template: string;
  material: string;
  ring_size: string;
  weight_g?: number;
  glb_asset_id?: string;
  /** Stone group to `SKU xN`. */
  stones: Record<string, string>;
  /** Never the text or the source: those are deleted with the engraving. */
  engravings: { type: string; zone: string }[];
}

export function readSnapshot(value: unknown): OrderedDesign {
  const stored = value as StoredSnapshot;
  return {
    designId: stored.design_id,
    designType: stored.design_type,
    templateName: stored.template,
    materialName: stored.material,
    ringSizeCode: stored.ring_size,
    weightG: stored.weight_g,
    glbAssetId: stored.glb_asset_id,
  };
}

/** `orders.delivery_address` has the same keys as in the program. */
export function readAddress(value: unknown): DeliveryPoint | undefined {
  return (value as DeliveryPoint | null) ?? undefined;
}

/** Drops the keys without a value: Prisma refuses `undefined` inside JSON. */
export function toJson(value: object): Prisma.InputJsonObject {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;
}

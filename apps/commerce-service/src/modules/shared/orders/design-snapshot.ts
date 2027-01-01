import type { DesignType } from '@app/contracts';

/** `ring_items.design_snapshot` with its stored keys (Ordering document, 6.2). */
export interface StoredSnapshot {
  /** Given back to the cart when the order is cancelled before the deposit, unless it was bought now. */
  design_id: string;
  bought_now?: BoughtNow;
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
  /** The customer turned the Digital Memory on after the deposit. Before it, the design says so. */
  memory_enabled?: boolean;
}

/**
 * Bought without the cart. RING: one from the shop, whose design was made for this order alone.
 * DESIGN: one the customer had before.
 */
export type BoughtNow = 'RING' | 'DESIGN';

/** What was ordered, whatever happens to the catalog. */
export interface OrderedDesign {
  readonly designId: string;
  readonly boughtNow?: BoughtNow;
  readonly designType: DesignType;
  readonly templateName: string;
  readonly materialName: string;
  readonly ringSizeCode: string;
  readonly weightG?: number;
  readonly glbAssetId?: string;
}

export function readSnapshot(value: unknown): OrderedDesign {
  const stored = value as StoredSnapshot;
  return {
    designId: stored.design_id,
    boughtNow: stored.bought_now,
    designType: stored.design_type,
    templateName: stored.template,
    materialName: stored.material,
    ringSizeCode: stored.ring_size,
    weightG: stored.weight_g,
    glbAssetId: stored.glb_asset_id,
  };
}

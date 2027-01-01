import type { Prisma } from '../../../../generated/prisma/client';
import type { DesignConfig } from './design-config';
import { readStoredConfig } from './design-config-json';

/** A version of a Custom ring as it was sent for its price. */
export interface QuotedRing extends DesignConfig {
  readonly name?: string;
  readonly ringVariantId?: string;
  readonly glbAssetId?: string;
}

/** The ring in `quote_requests.design_snapshot` (Design document, 4.3). */
export interface StoredRing {
  name?: string;
  ring_variant_id?: string;
  glb_asset_id?: string;
}

export function readQuotedRing(snapshot: Prisma.JsonValue): QuotedRing {
  const { name, ring_variant_id, glb_asset_id } =
    snapshot as unknown as StoredRing;
  return {
    ...readStoredConfig(snapshot),
    name,
    ringVariantId: ring_variant_id,
    glbAssetId: glb_asset_id,
  };
}

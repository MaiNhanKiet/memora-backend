import type { DesignStatus, DesignType } from '@app/contracts';
import type { ring_designs } from '../../../../../generated/prisma/client';
import type { RingDesign } from '../domain/ring-design';
import { readStoredConfig } from '../../../shared/ring-designs/design-config-json';

export function toRingDesign(row: ring_designs): RingDesign {
  return {
    ...readStoredConfig(row.design_config),
    id: row.id,
    name: row.name ?? undefined,
    designType: row.design_type as DesignType,
    status: row.status as DesignStatus,
    ringVariantId: row.ring_variant_id ?? undefined,
    glbAssetId: row.glb_asset_id ?? undefined,
    quantity: row.quantity,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

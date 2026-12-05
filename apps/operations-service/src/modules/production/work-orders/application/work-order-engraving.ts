import type { ProductionWorkOrder } from '@app/contracts';
import type { EngravingAssetPort } from '../../../personalization/placement/application/engraving-asset.port';
import type { WorkOrderDetailRecord } from './work-order.repository';

/** Replaces the stored asset key by a presigned URL (never logged); NONE rings stay without it. */
export async function withEngravingUrl(
  record: WorkOrderDetailRecord,
  assets: EngravingAssetPort,
): Promise<ProductionWorkOrder> {
  const { engraving, ...rest } = record;
  if (engraving === undefined) {
    return rest;
  }
  const { vectorAssetKey, ...visible } = engraving;
  return {
    ...rest,
    engraving: {
      ...visible,
      svgUrl: await assets.presignEngravingAsset(vectorAssetKey),
    },
  };
}

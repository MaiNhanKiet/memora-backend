import { createHash } from 'node:crypto';
import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import {
  ObjectTooLargeError,
  type ObjectStoragePort,
} from '../../../personalization/shared/object-storage/object-storage.port';
import type { ProductionEngraving, ProductionWorkOrder } from '@app/contracts';
import type { EngravingAssetPort } from '../../../personalization/placement/application/engraving-asset.port';
import type {
  StoredEngraving,
  WorkOrderDetailRecord,
} from './work-order.repository';

/** Swaps the stored asset key for a presigned URL (never logged). */
export async function presignStoredEngraving(
  engraving: StoredEngraving,
  assets: EngravingAssetPort,
): Promise<ProductionEngraving> {
  const { vectorAssetKey, ...visible } = engraving;
  return {
    ...visible,
    svgUrl: await assets.presignEngravingAsset(vectorAssetKey),
  };
}

/** Replaces the stored asset key by a presigned URL (never logged); NONE rings stay without it. */
export async function withEngravingUrl(
  record: WorkOrderDetailRecord,
  assets: EngravingAssetPort,
): Promise<ProductionWorkOrder> {
  const { engraving, ...rest } = record;
  if (engraving === undefined) {
    return rest;
  }
  return {
    ...rest,
    engraving: await presignStoredEngraving(engraving, assets),
  };
}

export async function checksumLockedSvg(
  storage: ObjectStoragePort,
  assetKey: string,
): Promise<string> {
  let bytes: Uint8Array | undefined;
  try {
    bytes = await storage.getObject(assetKey, 10_000_000);
  } catch (cause) {
    if (cause instanceof ObjectTooLargeError)
      throw new ConflictException(
        'Locked laser asset exceeds the supported size',
        { cause },
      );
    throw new ServiceUnavailableException(
      'Could not verify the locked engraving asset',
      { cause },
    );
  }
  if (!bytes?.byteLength)
    throw new ConflictException('Locked engraving asset is unavailable');
  return createHash('sha256').update(bytes).digest('hex');
}

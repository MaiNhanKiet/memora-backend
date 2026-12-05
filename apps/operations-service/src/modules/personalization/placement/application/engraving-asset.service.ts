import { ConflictException, Inject, Injectable } from '@nestjs/common';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/object-storage/object-storage.port';
import {
  ORDER_PERSONALIZATION_CONTEXT_PORT,
  type OrderPersonalizationContextPort,
} from '../../shared/order-context/order-personalization-context.port';
import {
  EngravingAssetReason,
  type EngravingAssetPort,
  type LockedEngravingAsset,
  type LockedEngravingAssetQuery,
} from './engraving-asset.port';
import {
  PLACEMENT_REPOSITORY,
  type PlacementRepository,
} from './placement.repository';

const PRESIGN_SECONDS = 300;
const SVG = 'image/svg+xml';

@Injectable()
export class EngravingAssetService implements EngravingAssetPort {
  constructor(
    @Inject(ORDER_PERSONALIZATION_CONTEXT_PORT)
    private readonly orders: OrderPersonalizationContextPort,
    @Inject(PLACEMENT_REPOSITORY)
    private readonly placements: PlacementRepository,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async getLockedEngravingAsset(
    query: LockedEngravingAssetQuery,
  ): Promise<LockedEngravingAsset> {
    const order = await this.orders.getOrderPersonalizationContext(
      query.orderId,
    );
    const item = order?.ringItems.find(
      (ring) => ring.ringItemId === query.ringItemId,
    );
    // The package type is only known for the current version: anything else fails closed.
    if (
      item === undefined ||
      item.currentVersionId !== query.ringItemVersionId
    ) {
      throw notApproved();
    }
    if (item.personalizationPackage === 'NONE') {
      return { kind: 'NONE' };
    }

    const placement = await this.placements.findPlacement(
      query.ringItemVersionId,
    );
    if (
      placement === undefined ||
      placement.ringItemVersionId !== query.ringItemVersionId ||
      placement.vectorAssetKey === ''
    ) {
      throw notApproved();
    }
    const approvedHash = await this.placements.findLatestApprovalHash(
      query.ringItemVersionId,
    );
    if (
      approvedHash === undefined ||
      approvedHash !== placement.placementHash
    ) {
      throw notApproved();
    }
    if (!(await this.storage.objectExists(placement.vectorAssetKey))) {
      throw new ConflictException(EngravingAssetReason.ENGRAVING_ASSET_MISSING);
    }
    return {
      kind: 'ENGRAVED',
      sourceType: item.personalizationPackage,
      vectorAssetKey: placement.vectorAssetKey,
      placementSnapshot: {
        sourceId: placement.sourceId,
        surfaceId: placement.surfaceId,
        surfaceType: placement.surfaceType,
        centerUMm: placement.centerUMm ?? null,
        centerAngleDeg: placement.centerAngleDeg ?? null,
        centerVMm: placement.centerVMm,
        widthMm: placement.widthMm,
        heightMm: placement.heightMm,
        rotationDeg: placement.rotationDeg,
        segmentStartMs: placement.segmentStartMs ?? null,
        segmentEndMs: placement.segmentEndMs ?? null,
        waveStyle: placement.waveStyle ?? null,
      },
      placementHash: placement.placementHash,
      mappingVersion: placement.mappingVersion,
      constraintsHash: placement.constraintsHash,
    };
  }

  async presignEngravingAsset(vectorAssetKey: string): Promise<string> {
    const presigned = await this.storage.presignGet(vectorAssetKey, {
      expiresInSeconds: PRESIGN_SECONDS,
      contentType: SVG,
    });
    return presigned.url;
  }
}

function notApproved(): ConflictException {
  return new ConflictException(EngravingAssetReason.ENGRAVING_NOT_APPROVED);
}

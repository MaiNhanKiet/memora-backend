/**
 * Cross-domain port (Production reads it). Personalization owns the engraving data of a ring
 * item version: this port hands Production the approved, locked vector asset, or NONE. No Nest,
 * Prisma or gRPC types here. Reason codes travel as the 409 message.
 */
export type EngravingSourceType = 'FINGERPRINT' | 'SOUNDWAVE';

/** Everything that positions the engraving on the ring (mm / degrees / ms). */
export interface EngravingPlacementSnapshot {
  readonly sourceId: string;
  readonly surfaceId: string;
  readonly surfaceType: string;
  readonly centerUMm: number | null;
  readonly centerAngleDeg: number | null;
  readonly centerVMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly rotationDeg: number;
  readonly segmentStartMs: number | null;
  readonly segmentEndMs: number | null;
  readonly waveStyle: string | null;
}

export type LockedEngravingAsset =
  | { readonly kind: 'NONE' }
  | {
      readonly kind: 'ENGRAVED';
      readonly sourceType: EngravingSourceType;
      readonly vectorAssetKey: string;
      readonly placementSnapshot: EngravingPlacementSnapshot;
      readonly placementHash: string;
      readonly mappingVersion: string;
      readonly constraintsHash: string;
    };

export interface LockedEngravingAssetQuery {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
}

export const EngravingAssetReason = {
  /** Placement missing, or its hash differs from the latest customer approval. */
  ENGRAVING_NOT_APPROVED: 'ENGRAVING_NOT_APPROVED',
  /** The vector file is no longer in object storage (e.g. PERSO-035 re-segment). */
  ENGRAVING_ASSET_MISSING: 'ENGRAVING_ASSET_MISSING',
} as const;

export interface EngravingAssetPort {
  /**
   * NONE for a ring whose personalization package is NONE. For FINGERPRINT / SOUNDWAVE the
   * placement of that exact version must match the latest customer approval hash
   * (409 ENGRAVING_NOT_APPROVED) and the vector file must exist (409 ENGRAVING_ASSET_MISSING).
   */
  getLockedEngravingAsset(
    query: LockedEngravingAssetQuery,
  ): Promise<LockedEngravingAsset>;

  /** Short-lived (300 s) presigned GET URL of a vector asset. Callers must never log it. */
  presignEngravingAsset(vectorAssetKey: string): Promise<string>;
}

export const ENGRAVING_ASSET_PORT = Symbol('ENGRAVING_ASSET_PORT');

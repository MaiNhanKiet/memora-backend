/** The active source binding of a ring item, with the source it points to. */
export interface BoundSourceRecord {
  readonly sourceId: string;
  readonly sourceType: string;
  readonly status: string;
  /** `personalization_sources.metadata_json`; read with artwork-state / wavecode-state. */
  readonly metadata: Readonly<Record<string, unknown>>;
}

/** One stored placement (`personalization_placements`). */
export interface PlacementRecord {
  readonly ringItemVersionId: string;
  readonly sourceId: string;
  readonly surfaceId: string;
  readonly surfaceType: string;
  readonly centerUMm: number | undefined;
  readonly centerAngleDeg: number | undefined;
  readonly centerVMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly rotationDeg: number;
  readonly segmentStartMs: number | undefined;
  readonly segmentEndMs: number | undefined;
  readonly vectorAssetKey: string;
  readonly mappingVersion: string;
  readonly constraintsHash: string;
  readonly placementHash: string;
  readonly updatedAt: Date;
}

export type PlacementWrite = Omit<PlacementRecord, 'updatedAt'> & {
  readonly customerIdentityId: string;
};

export interface PlacementRepository {
  /**
   * The active binding of `ringItemId` whose source belongs to `ownerCustomerIdentityId` and
   * is not DELETED. Undefined when there is none.
   */
  findBoundSource(
    ringItemId: string,
    ownerCustomerIdentityId: string,
  ): Promise<BoundSourceRecord | undefined>;

  /**
   * True when an ACCEPTED (not revoked) consent of `ownerCustomerIdentityId` covers
   * `ringItemId` and is linked to the source that is actively bound to that ring item.
   */
  hasAcceptedConsent(
    ringItemId: string,
    ownerCustomerIdentityId: string,
  ): Promise<boolean>;

  findPlacement(
    ringItemVersionId: string,
  ): Promise<PlacementRecord | undefined>;

  /** One row per version (unique ring_item_version_id): insert or replace. */
  savePlacement(write: PlacementWrite): Promise<PlacementRecord>;

  /** Placement hash of the latest CUSTOMER_APPROVAL of the version. */
  findLatestApprovalHash(
    ringItemVersionId: string,
  ): Promise<string | undefined>;

  /**
   * Inserts a `CUSTOMER_APPROVAL` / `APPROVE` design review with `{ placementHash }` as evidence
   * unless an identical row (same version and hash) already exists. True when a row was written.
   */
  recordApproval(
    ringItemVersionId: string,
    customerIdentityId: string,
    placementHash: string,
  ): Promise<boolean>;
}

export const PLACEMENT_REPOSITORY = Symbol('PLACEMENT_REPOSITORY');

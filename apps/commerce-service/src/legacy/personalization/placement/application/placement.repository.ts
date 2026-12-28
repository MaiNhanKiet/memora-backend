/** The active source binding of a ring item, with the source it points to. */
export interface BoundSourceRecord {
  readonly sourceId: string;
  readonly sourceType: string;
  readonly status: string;
  /** Uploaded audio of a SOUNDWAVE source (the worker re-renders ring wavecodes from it). */
  readonly rawAssetKey?: string;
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
  /** SOUNDWAVE: wave style of this ring item version (NULL on rows saved before the column). */
  readonly waveStyle: string | undefined;
  readonly vectorAssetKey: string;
  readonly mappingVersion: string;
  readonly constraintsHash: string;
  readonly placementHash: string;
  readonly updatedAt: Date;
  /** Ring wavecode renders ("Try", PERSO-016) of this ring item version; limit 20. */
  readonly ringWavecodeRenders: number;
  /** AR scannability (A4): TOT | DAT | YEU | KHONG_QUET_DUOC | PENDING; unset = never checked. */
  readonly arVerdict?: string;
  readonly arArtworkSha256?: string;
  readonly arCheckerVersion?: string;
  readonly arCheckedAt?: Date;
}

/** Result of one AR check, stored next to the placement it measured. */
export interface ArCheckWrite {
  readonly ringItemVersionId: string;
  /** Only written while the stored placement still has this hash (a newer save wins). */
  readonly placementHash: string;
  readonly verdict: string;
  readonly artworkSha256?: string;
  readonly checkerVersion?: string;
  readonly checkedAt?: Date;
}

export type PlacementWrite = Omit<
  PlacementRecord,
  | 'updatedAt'
  | 'arVerdict'
  | 'arArtworkSha256'
  | 'arCheckerVersion'
  | 'arCheckedAt'
  | 'ringWavecodeRenders'
> & {
  readonly customerIdentityId: string;
  /** True when this save rendered a new ring wavecode: adds one to the render count. */
  readonly countsRingRender?: boolean;
};

/** One CUSTOMER_APPROVAL design review: the "review" a Manager decides on (PERSO-020..022). */
export interface ApprovalReviewRecord {
  readonly reviewId: string;
  readonly ringItemVersionId: string;
  readonly approvedAt: Date;
  readonly placementHash: string;
  /** False when a newer CUSTOMER_APPROVAL exists for the same version. */
  readonly isLatest: boolean;
}

export interface ManagerReviewWrite {
  readonly ringItemVersionId: string;
  readonly actorUserId: string;
  readonly decision: 'APPROVE' | 'REQUEST_CHANGES';
  readonly notes: string | undefined;
  readonly placementHash: string;
}

export interface PlacementRepository {
  /**
   * Runs `work` while holding a Postgres advisory transaction lock keyed by the ring item
   * version, so a placement write and a submit-for-review (check hash -> transition) of the
   * same version never interleave.
   */
  withVersionLock<T>(
    ringItemVersionId: string,
    work: () => Promise<T>,
  ): Promise<T>;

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

  /** Stores the AR result of a placement; false when the placement changed or is gone. */
  saveArCheck(write: ArCheckWrite): Promise<boolean>;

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

  /**
   * Latest CUSTOMER_APPROVAL (APPROVE) per version, oldest first, for versions that have no
   * MANAGER_REVIEW APPROVE yet (a Manager approval is terminal for that version). Commerce
   * decides which of them is currently SUBMITTED.
   */
  listPendingApprovals(): Promise<readonly ApprovalReviewRecord[]>;

  /** The CUSTOMER_APPROVAL row `reviewId`, or undefined when it is not one. */
  findApprovalReview(
    reviewId: string,
  ): Promise<ApprovalReviewRecord | undefined>;

  /** Order ids this source is (or was) bound in; used to find the order of a version. */
  findOrderIdsOfSource(sourceId: string): Promise<readonly string[]>;

  /** The source `sourceId` with its metadata, whoever owns it (AR target: the locked design). */
  findSourceById(sourceId: string): Promise<BoundSourceRecord | undefined>;

  /** Source actively bound to `ringItemId`, whoever owns it (Manager read, no owner check). */
  findActiveBoundSource(
    ringItemId: string,
  ): Promise<BoundSourceRecord | undefined>;

  /** Decision of the latest MANAGER_REVIEW of the version. */
  findLatestManagerDecision(
    ringItemVersionId: string,
  ): Promise<'APPROVE' | 'REQUEST_CHANGES' | undefined>;

  /** Inserts one `MANAGER_REVIEW` design review (actor = Manager user id). */
  recordManagerReview(write: ManagerReviewWrite): Promise<void>;
}

export const PLACEMENT_REPOSITORY = Symbol('PLACEMENT_REPOSITORY');

export const PERSONALIZATION_DATA_RIGHTS_REPOSITORY = Symbol(
  'PERSONALIZATION_DATA_RIGHTS_REPOSITORY',
);

/** A ring item of the order's ACTIVE design lock and the artwork objects locked for it. */
export interface LockedRingArtwork {
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly artworkKeys: readonly string[];
}

export interface OrderErasureState {
  readonly orderId: string;
  /** A pre-lock cancellation purge (C2) owns this order's source data. */
  readonly purgeScheduled: boolean;
  /** Undefined when the order has no ACTIVE design lock. */
  readonly lockedRings: readonly LockedRingArtwork[] | undefined;
  /** Personalization object keys the DB still references for the order's source data. */
  readonly recordedKeys: readonly string[];
}

export interface CompleteOrderErasureInput {
  readonly orderId: string;
  readonly customerIdentityId: string;
  readonly requestId: string;
  readonly now: Date;
  readonly objectsDeleted: number;
  /** Artwork objects kept until the warranty ends (never cleared from the DB here). */
  readonly keptKeys: ReadonlySet<string>;
  readonly rings: readonly LockedRingArtwork[];
}

/** Exportable file of the customer (original fingerprint image or audio). */
export interface DataSubjectFileRef {
  /** Archive path without extension, e.g. `fingerprint/session-{id}/attempt-1`. */
  readonly path: string;
  readonly key: string;
}

export interface DataSubjectExportData {
  readonly document: Record<string, unknown>;
  readonly files: readonly DataSubjectFileRef[];
}

export interface PendingArtworkRetention {
  readonly id: string;
  readonly orderId: string;
  readonly ringItemId: string;
  readonly artworkKeys: readonly string[];
}

export interface ArtworkRetentionState {
  /** First sale handover of the ring (order- or ring-scoped); undefined when not handed over. */
  readonly handedOverAt: Date | undefined;
  readonly hasOpenClaim: boolean;
}

export interface PersonalizationDataRightsRepository {
  /** Orders whose personalization data belongs to the customer (consents, sources, sessions). */
  findCustomerOrderIds(customerIdentityId: string): Promise<string[]>;
  getOrderErasureState(orderId: string): Promise<OrderErasureState>;
  /**
   * After the objects are deleted: clears the DB references to them (raw / processed keys, attempt
   * image references, placements and source vectors that are not kept artwork), marks the sources
   * and writes one erasure row per locked ring (a repeat keeps the first row). Idempotent.
   */
  completeOrderErasure(input: CompleteOrderErasureInput): Promise<void>;

  readExport(customerIdentityId: string): Promise<DataSubjectExportData>;

  /** Rows whose artwork is still kept, by id, after `afterId` (keyset paging). */
  findPendingArtwork(
    limit: number,
    afterId?: string,
  ): Promise<PendingArtworkRetention[]>;
  /** Artwork keys of every pending row except `exceptId` (a key shared by two rings waits for both). */
  findOtherPendingArtworkKeys(exceptId: string): Promise<Set<string>>;
  getArtworkRetentionState(
    orderId: string,
    ringItemId: string,
  ): Promise<ArtworkRetentionState>;
  /** After the objects are deleted: clears their DB references and sets artwork_deleted_at. */
  completeArtworkDeletion(
    id: string,
    deletedKeys: readonly string[],
    now: Date,
  ): Promise<void>;
  recordArtworkFailure(id: string, now: Date, message: string): Promise<void>;
}

export const ORDER_SOURCE_PURGE_REPOSITORY = Symbol(
  'ORDER_SOURCE_PURGE_REPOSITORY',
);

export interface DueOrderSourcePurge {
  readonly orderId: string;
  readonly dueAt: Date;
}

/** Audit counts stored in `order_source_purges.result_json`. */
export interface OrderSourcePurgeResult {
  readonly objectsDeleted: number;
  readonly sources: number;
  readonly captureAttempts: number;
  readonly placements: number;
  readonly bindingsReleased: number;
}

export interface OrderSourcePurgeRepository {
  /** Purges due at `now` and not done yet, oldest first. */
  findDue(now: Date, limit: number): Promise<DueOrderSourcePurge[]>;
  /** Object keys the DB still references for the order's source data (sources, attempts, placements). */
  findRecordedObjectKeys(orderId: string): Promise<string[]>;
  /**
   * After the objects are deleted: removes the DB references (source keys, checksums and derived
   * metadata, attempt image references, placements, active bindings) and marks the purge done.
   * Returns undefined when the purge is unknown or already done (idempotent).
   */
  completePurge(
    orderId: string,
    now: Date,
    objectsDeleted: number,
  ): Promise<OrderSourcePurgeResult | undefined>;
  /** Keeps the purge pending; the next run retries it. */
  recordFailure(orderId: string, now: Date, message: string): Promise<void>;
}

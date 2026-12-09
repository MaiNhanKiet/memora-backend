/**
 * DATA-01 (WP-C3): the memory domain's operations on one data subject (the owner customer
 * identity of memory cards), used by the platform data-rights execution. Every method is
 * idempotent: a repeat after a crash finishes the work or changes nothing.
 */
export interface MemoryExportMedia {
  /** Relative path inside the export archive. */
  readonly path: string;
  readonly key: string;
}

export interface MemoryExport {
  /** JSON-serialisable memory data: cards, contents (text and metadata) and access grants. */
  readonly data: Record<string, unknown>;
  readonly media: readonly MemoryExportMedia[];
}

export interface MemoryDataSubjectPort {
  exportOwnerMemories(customerIdentityId: string): Promise<MemoryExport>;
  /** Reads a media object for the export; undefined when missing. */
  readMedia(key: string, maxBytes: number): Promise<Uint8Array | undefined>;
  /**
   * Revokes every PENDING or ACTIVE access grant (invitations and accepted shares) of the
   * owner's cards and clears their invitation and session tokens.
   */
  revokeOwnerAccess(
    customerIdentityId: string,
    revokedByUserId: string | undefined,
    now: Date,
  ): Promise<{ readonly revoked: number }>;
  /**
   * Moves every card of the owner that is not DELETED to ERASED and clears its PIN. An ERASED
   * card is never refilled; its AR target is kept, so the AR still recognises the ring.
   */
  eraseOwnerCards(
    customerIdentityId: string,
    now: Date,
  ): Promise<{ readonly erased: number }>;
  /** Deletes every media object of the owner's ERASED cards (recorded keys and the card prefix). */
  deleteErasedCardMedia(
    customerIdentityId: string,
  ): Promise<{ readonly objectsDeleted: number }>;
  /** Deletes the content rows of the owner's ERASED cards. */
  deleteErasedCardContents(
    customerIdentityId: string,
  ): Promise<{ readonly deleted: number }>;
}

export const MEMORY_DATA_SUBJECT = Symbol('MEMORY_DATA_SUBJECT');

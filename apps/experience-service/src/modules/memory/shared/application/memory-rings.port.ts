import type {
  MemoryRing,
  RingMatch,
  RingSignature,
  VerifiedActor,
} from '@app/contracts';

export const MEMORY_RINGS = Symbol('MEMORY_RINGS');

/** What Commerce knows about the rings. Every call rejects with 503 while it does not answer. */
export interface MemoryRings {
  /** Those of this buyer, newest order first. `ringItemIds` absent: all of them. */
  listOwn(
    actor: VerifiedActor,
    ringItemIds?: readonly string[],
  ): Promise<MemoryRing[]>;
  /** The files a claim or an engraving source still points to. */
  listUsedFiles(assetIds: readonly string[]): Promise<string[]>;
  /** What is engraved on this ring and can be shown on its memory. Ask first who may see it. */
  signature(ringItemId: string): Promise<RingSignature>;
  /** 400 for a frame that cannot be read. */
  match(frame: Uint8Array, ringItemIds: readonly string[]): Promise<RingMatch>;
}

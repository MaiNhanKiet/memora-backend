import type { MemoryRing, RingSignature, ScannedRing } from '@app/contracts';

export const MEMORY_RING_READER = Symbol('MEMORY_RING_READER');

/** A ring with a sound wave, so a camera can tell it from another one. */
export interface ScannableRing {
  readonly ringItemId: string;
  readonly artworkAssetId: string;
}

export interface MemoryRingReader {
  /** The newest order first. */
  own(
    customerId: string,
    ringItemIds?: readonly string[],
  ): Promise<MemoryRing[]>;
  /** In the order that is asked. */
  scannable(ringItemIds: readonly string[]): Promise<ScannableRing[]>;
  /** The links are not signed yet. */
  scanned(ringItemId: string): Promise<ScannedRing | undefined>;
  /** Empty: no sound wave and no fingerprint, or no drawing of it yet. */
  signature(ringItemId: string): Promise<RingSignature>;
  /** Those a claim or an engraving source points to. */
  usedFiles(assetIds: readonly string[]): Promise<string[]>;
}

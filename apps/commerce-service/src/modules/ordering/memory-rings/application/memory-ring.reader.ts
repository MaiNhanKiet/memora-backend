import type { MemoryRing, RingSignature, ScannedRing } from '@app/contracts';

export const MEMORY_RING_READER = Symbol('MEMORY_RING_READER');

/** One sound wave of a ring, so a camera can tell the ring from another one. A ring may have several. */
export interface ScannableWave {
  readonly ringItemId: string;
  readonly artworkAssetId: string;
}

export interface MemoryRingReader {
  /** The newest order first. */
  own(
    customerId: string,
    ringItemIds?: readonly string[],
  ): Promise<MemoryRing[]>;
  /** Every sound wave, the rings in the order that is asked. */
  scannable(ringItemIds: readonly string[]): Promise<ScannableWave[]>;
  /** The ring with the wave the camera saw. The links are not signed yet. */
  scanned(wave: ScannableWave): Promise<ScannedRing | undefined>;
  /** Empty: no sound wave and no fingerprint, or no drawing of it yet. */
  signature(ringItemId: string): Promise<RingSignature>;
  /** Those a claim or an engraving source points to. */
  usedFiles(assetIds: readonly string[]): Promise<string[]>;
}

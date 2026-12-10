import type { MemorySignatureArtwork } from '@app/contracts';

export const SIGNATURE_ARTWORK_SIGNER = Symbol('SIGNATURE_ARTWORK_SIGNER');

/** MK-SIG: signs the processed engraving artwork of a ring (owned by Operations). */
export interface SignatureArtworkSigner {
  /** Resolves undefined on any failure or when there is no locked artwork: never fails a read. */
  sign(ringItemId: string): Promise<MemorySignatureArtwork | undefined>;
}

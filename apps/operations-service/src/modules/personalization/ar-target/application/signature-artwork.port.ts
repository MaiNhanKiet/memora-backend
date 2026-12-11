import type { SignatureArtworkKind } from '@app/contracts';

/** MK-SIG: the engraving artwork of a ring's production-locked design version. */
export interface LockedSignatureArtwork {
  readonly assetKey: string;
  readonly kind: SignatureArtworkKind;
}

export interface SignatureArtworkReader {
  /** Undefined when the ring has no ACTIVE design lock or its locked version has no placement. */
  lockedArtwork(
    ringItemId: string,
  ): Promise<LockedSignatureArtwork | undefined>;
  /** AR scan 3D: the order and version of the ring's ACTIVE design lock, or undefined. */
  lockedVersion(
    ringItemId: string,
  ): Promise<{ orderId: string; ringItemVersionId: string } | undefined>;
}

export const SIGNATURE_ARTWORK_READER = Symbol('SIGNATURE_ARTWORK_READER');

/**
 * Kind of a placement vector key, or undefined when it is not a processed artwork SVG under
 * personalization/fingerprint/ or personalization/soundwave/ (so nothing else can be signed).
 */
export function signatureArtworkKindOf(
  key: string,
): SignatureArtworkKind | undefined {
  if (!key.endsWith('.svg') || key.split('/').some((part) => part === '..')) {
    return undefined;
  }
  if (key.startsWith('personalization/fingerprint/')) return 'FINGERPRINT';
  if (key.startsWith('personalization/soundwave/')) return 'SOUNDWAVE';
  return undefined;
}

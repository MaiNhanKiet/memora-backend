import type { ArTargetUrls } from '@app/contracts';

export const AR_TARGET_SIGNER = Symbol('AR_TARGET_SIGNER');

/** Signs short-lived download URLs for a card's AR target (owned by Operations). */
export interface ArTargetSigner {
  /** Resolves undefined on any failure: callers omit `arTarget` and never fail the response. */
  sign(arTargetAssetKey: string): Promise<ArTargetUrls | undefined>;
}

/** Adds `arTarget` to a response of an already-authorized viewer when the card has a target. */
export async function withArTarget<T extends { arTarget?: ArTargetUrls }>(
  response: T,
  card: { readonly arTargetAssetKey?: string },
  signer: ArTargetSigner,
): Promise<T> {
  if (!card.arTargetAssetKey) return response;
  const arTarget = await signer
    .sign(card.arTargetAssetKey)
    .catch(() => undefined);
  return arTarget ? { ...response, arTarget } : response;
}

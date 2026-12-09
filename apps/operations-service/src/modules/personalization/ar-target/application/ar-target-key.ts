const UUID =
  '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

/** The only keys the AR target URLs are signed for: `personalization/ar/{orderId}/{ringItemId}/target.png`. */
const AR_TARGET_PNG_KEY = new RegExp(
  `^personalization/ar/(${UUID})/(${UUID})/target\\.png$`,
);

export function isArTargetPngKey(key: unknown): key is string {
  return typeof key === 'string' && AR_TARGET_PNG_KEY.test(key);
}

/** `target.json` sits next to `target.png` (worker contract). */
export function arTargetManifestKey(pngKey: string): string {
  return pngKey.replace(/target\.png$/, 'target.json');
}

import { createHash } from 'node:crypto';

export function computePlanFingerprint(
  lots: readonly { stockLotId: string; quantity: number }[],
  certifiedGemstoneIds: readonly string[],
): string {
  const parts = [
    ...lots.map((lot) => `lot:${lot.stockLotId}:${lot.quantity}`).sort(),
    ...certifiedGemstoneIds.map((id) => `gem:${id}`).sort(),
  ];
  return createHash('sha256')
    .update(parts.join('|'))
    .digest('hex')
    .slice(0, 16);
}

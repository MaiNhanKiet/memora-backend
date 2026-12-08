import { createHash } from 'node:crypto';

export interface RingItemVersionContent {
  readonly targetSize: number;
  readonly memoryEnabled: boolean;
  readonly changeReason?: string | null;
}

/**
 * Content revision of a ring item version. ring_item_versions has no updated_at
 * column, so the revision is a short hash of the fields the customer can edit
 * through ORDER-009: target size, memory flag and change reason.
 */
export function computeRingItemVersionRevision(
  content: RingItemVersionContent,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        Number(content.targetSize).toFixed(2),
        content.memoryEnabled,
        content.changeReason ?? null,
      ]),
    )
    .digest('hex')
    .slice(0, 16);
}

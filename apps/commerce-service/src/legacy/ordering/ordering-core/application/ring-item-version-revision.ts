import { createHash } from 'node:crypto';

export interface RingItemVersionGemstoneContent {
  readonly slotNumber: number;
  readonly gemstoneOptionId: string;
  readonly certifiedGemstoneId?: string | null;
}

export interface RingItemVersionContent {
  readonly targetSize: number;
  readonly memoryEnabled: boolean;
  readonly changeReason?: string | null;
  /** Current stone selections of the version. Part of the revision, so a stone change is detected. */
  readonly gemstones: readonly RingItemVersionGemstoneContent[];
}

/**
 * Content revision of a ring item version. ring_item_versions has no updated_at
 * column, so the revision is a short hash of everything the customer can edit
 * through ORDER-009: target size, memory flag, change reason and the stone
 * selection of each slot ([slotNumber, gemstoneOptionId, certifiedGemstoneId]).
 */
export function computeRingItemVersionRevision(
  content: RingItemVersionContent,
): string {
  const gemstones = content.gemstones
    .map((gem) => [
      gem.slotNumber,
      gem.gemstoneOptionId.toLowerCase(),
      gem.certifiedGemstoneId?.toLowerCase() ?? null,
    ])
    .sort(
      (a, b) =>
        Number(a[0]) - Number(b[0]) ||
        String(a[1]).localeCompare(String(b[1])) ||
        String(a[2] ?? '').localeCompare(String(b[2] ?? '')),
    );
  return createHash('sha256')
    .update(
      JSON.stringify([
        Number(content.targetSize).toFixed(2),
        content.memoryEnabled,
        content.changeReason ?? null,
        gemstones,
      ]),
    )
    .digest('hex')
    .slice(0, 16);
}

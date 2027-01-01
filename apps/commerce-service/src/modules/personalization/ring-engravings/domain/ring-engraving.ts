import { createHash } from 'node:crypto';
import type {
  PricedEngravingType,
  RingEngravingStatus,
  RingEngravingStep,
} from '@app/contracts';

/** `engraving_config` with its stored keys (Personalization document, 3.4). */
export interface EngravingConfig {
  readonly font?: string;
  readonly height_mm?: number;
  readonly style?: string;
  readonly segment_start_ms?: number;
}

export interface StoredEngraving {
  readonly id: string;
  readonly engravingType: PricedEngravingType;
  readonly zoneCode: string;
  readonly status: RingEngravingStatus;
  readonly text?: string;
  readonly config: EngravingConfig;
  readonly sourceId?: string;
  /** Absent when the customer has deleted the source. */
  readonly sourceName?: string;
  readonly artworkAssetId?: string;
  readonly confirmedAt?: Date;
}

export function nextStepOf({
  status,
  sourceId,
}: Pick<StoredEngraving, 'status' | 'sourceId'>):
  RingEngravingStep | undefined {
  if (status === 'CONFIRMED') return undefined;
  if (status === 'WAITING_CONFIRM') return 'CONFIRM';
  return sourceId === undefined ? 'GIVE_FINGERPRINT' : 'CHOOSE_PRINT';
}

/**
 * Stands for what the customer sees: the content and the file of every engraving of the ring. The
 * state is not in it, so the same confirmation again fits. Undefined while content is missing.
 */
export function engravingTokenOf(
  engravings: readonly StoredEngraving[],
): string | undefined {
  if (
    engravings.length === 0 ||
    engravings.some(({ status }) => status === 'WAITING_CONTENT')
  ) {
    return undefined;
  }
  const shown = [...engravings]
    .sort((a, b) => (a.zoneCode < b.zoneCode ? -1 : 1))
    .map((item) => [
      item.id,
      item.zoneCode,
      item.engravingType,
      item.text ?? null,
      item.config,
      item.sourceId ?? null,
      item.artworkAssetId ?? null,
    ]);
  return createHash('sha256').update(JSON.stringify(shown)).digest('hex');
}

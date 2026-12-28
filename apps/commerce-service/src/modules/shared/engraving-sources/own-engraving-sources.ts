import type { SourceType } from '@app/contracts';
import type { V3Client } from '../v3-client';
import { recordingDurationMs } from './canonical-recording';

/** What a design needs to know about a source it points to. */
export interface OwnEngravingSource {
  readonly sourceType: SourceType;
  readonly name: string;
  readonly isDeleted: boolean;
  /** The cleaned file of a sound wave. Absent: it was never cleaned. */
  readonly recording?: {
    readonly assetId: string;
    readonly durationMs: number;
  };
}

/** By id. An unknown source and one of somebody else are both missing. */
export async function ownEngravingSources(
  client: V3Client,
  customerId: string,
  sourceIds: readonly string[],
): Promise<ReadonlyMap<string, OwnEngravingSource>> {
  if (sourceIds.length === 0) return new Map();
  const rows = await client.engraving_sources.findMany({
    where: { id: { in: [...new Set(sourceIds)] }, customer_id: customerId },
    select: {
      id: true,
      source_type: true,
      name: true,
      deleted_at: true,
      assets_engraving_sources_processed_asset_idToassets: {
        select: { id: true, size_bytes: true },
      },
    },
  });
  return new Map(
    rows.map((row) => {
      const file = row.assets_engraving_sources_processed_asset_idToassets;
      const sourceType = row.source_type as SourceType;
      return [
        row.id,
        {
          sourceType,
          name: row.name,
          isDeleted: row.deleted_at !== null,
          recording:
            file && sourceType === 'SOUNDWAVE'
              ? {
                  assetId: file.id,
                  durationMs: recordingDurationMs(Number(file.size_bytes)),
                }
              : undefined,
        },
      ];
    }),
  );
}

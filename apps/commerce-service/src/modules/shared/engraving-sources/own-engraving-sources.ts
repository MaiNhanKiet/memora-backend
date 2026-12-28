import type { SourceType } from '@app/contracts';
import type { V3Client } from '../v3-client';

/** What a design needs to know about a recording it points to. */
export interface OwnEngravingSource {
  readonly sourceType: SourceType;
  readonly name: string;
  readonly isDeleted: boolean;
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
    select: { id: true, source_type: true, name: true, deleted_at: true },
  });
  return new Map(
    rows.map((row) => [
      row.id,
      {
        sourceType: row.source_type as SourceType,
        name: row.name,
        isDeleted: row.deleted_at !== null,
      },
    ]),
  );
}

import type { V3Client } from '../../../shared/v3-client';

/** The first picture of each template that has one, by template id. */
export async function templateCovers(
  client: V3Client,
  templateIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (templateIds.length === 0) return new Map();
  const templates = await client.ring_templates.findMany({
    where: { id: { in: [...new Set(templateIds)] } },
    select: { id: true, gallery_asset_ids: true },
  });
  return new Map(
    templates.flatMap(({ id, gallery_asset_ids: [cover] }) =>
      cover === undefined ? [] : [[id, cover] as const],
    ),
  );
}

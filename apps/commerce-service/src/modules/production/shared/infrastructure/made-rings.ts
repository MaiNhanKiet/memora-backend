import type { V3Client } from '../../../shared/v3-client';

/** The rings that were finished once: more work on them is a rework, and their promised day is over. */
export async function madeRings(
  db: V3Client,
  ringItemIds: readonly string[],
): Promise<ReadonlySet<string>> {
  const rows = await db.work_orders.findMany({
    where: { ring_item_id: { in: [...ringItemIds] }, status: 'COMPLETED' },
    select: { ring_item_id: true },
  });
  return new Set(rows.map(({ ring_item_id }) => ring_item_id));
}

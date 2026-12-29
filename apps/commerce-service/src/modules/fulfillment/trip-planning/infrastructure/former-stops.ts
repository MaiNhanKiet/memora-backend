import type { V3Client } from '../../../shared/v3-client';

/** Each writes `deliveries: [before, after]`. */
const STOPS_CHANGED = [
  'DELIVERY_TRIP_PLANNED',
  'DELIVERY_TRIP_STOPS_SET',
  'DELIVERY_TRIP_CANCELLED',
];

/** Ids of the deliveries that these trips have or had. A stop keeps no trace of its last trip itself. */
export async function readFormerStops(
  db: V3Client,
  tripIds: readonly string[],
): Promise<ReadonlySet<string>> {
  const rows = await db.audit_events.findMany({
    where: {
      entity_type: 'delivery_trips',
      entity_id: { in: [...tripIds] },
      action: { in: STOPS_CHANGED },
    },
    select: { changes: true },
  });
  return new Set(
    rows.flatMap(({ changes }) => {
      const { deliveries = [] } = (changes ?? {}) as {
        deliveries?: string[][];
      };
      return deliveries.flat();
    }),
  );
}

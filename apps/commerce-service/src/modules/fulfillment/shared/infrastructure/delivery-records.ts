import type { ParcelCondition } from '@app/contracts';
import type { V3Client } from '../../../shared/v3-client';
import type { DeliveryRecord } from '../domain/delivery-record';

/** Rows of the audit log that hold what the staff wrote: a delivery has no columns for it. */
export const RECORDS = {
  PARCEL_ISSUE: 'DELIVERY_PARCEL_ISSUE',
  NOT_DELIVERED: 'DELIVERY_NOT_DELIVERED',
  RETURNED: 'DELIVERY_RETURNED',
} as const;

/** By delivery; one without such rows is not in it. */
export async function readDeliveryRecords(
  db: V3Client,
  deliveryIds: readonly string[],
): Promise<ReadonlyMap<string, DeliveryRecord>> {
  const records = new Map<string, DeliveryRecord>();
  if (!deliveryIds.length) return records;
  const rows = await db.audit_events.findMany({
    where: {
      entity_type: 'deliveries',
      entity_id: { in: [...deliveryIds] },
      action: { in: Object.values(RECORDS) },
    },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  });
  for (const row of rows) {
    const id = row.entity_id!;
    records.set(id, { ...records.get(id), ...read(row) });
  }
  return records;
}

function read({
  action,
  changes,
  actor_user_id: actorUserId,
}: {
  action: string;
  changes: unknown;
  actor_user_id: string | null;
}): DeliveryRecord {
  const stored = changes as Record<string, string | undefined>;
  const { note } = stored;
  if (action === RECORDS.PARCEL_ISSUE) {
    return { parcelIssue: { tripId: stored.trip_id!, note: note! } };
  }
  if (action === RECORDS.RETURNED) {
    return { back: { condition: stored.condition as ParcelCondition, note } };
  }
  const assetId = stored.evidence_asset_id;
  return {
    failure: {
      reasonCode: stored.reason_code!,
      note,
      evidence:
        assetId && actorUserId
          ? { assetId, uploadedBy: actorUserId }
          : undefined,
    },
  };
}

import type {
  AppliedDeliveryRequest,
  OwnDeliveryAppliedAction,
  OwnDeliveryCustody,
  OwnDeliveryDetail,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { DELIVERY_DETAILS, toDelivery } from './prisma-delivery.repository';

/** Dedupe-key prefixes of the shipper's per-delivery commands (`<prefix>:<deliveryId>:<requestId>`). */
const DELIVERY_COMMANDS = {
  'delivery-custody': undefined,
  'delivery-qr-verified': 'VERIFY_RECIPIENT',
  'delivery-completed': 'COMPLETE_DELIVERY',
  'delivery-failed': 'REPORT_FAILED',
} as const satisfies Record<string, OwnDeliveryAppliedAction | undefined>;
const TRIP_COMMAND = 'delivery-trip-action';
const SHIPPER_CUSTODY_ACTIONS: readonly string[] = [
  'STAFF_RECEIVE',
  'REPORT_DISPATCH_EXCEPTION',
];
const SHIPPER_TRIP_ACTIONS: readonly string[] = [
  'START_TRIP',
  'REPORT_DELAY',
  'REPORT_INCIDENT',
];

type Db = Pick<
  Prisma.TransactionClient,
  'deliveries' | 'fulfillment_events' | 'handover_sessions'
>;

function jsonObject(
  value: Prisma.JsonValue | undefined,
): Prisma.JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
}

function text(value: Prisma.JsonValue | undefined) {
  return typeof value === 'string' ? value : undefined;
}

/**
 * M7 R3: one delivery as its currently assigned shipper sees it, with what their own writes
 * left on it. Undefined when the delivery is not assigned to `shipperId`, is a claim delivery,
 * or sits on a trip of another shipper or on a DRAFT or CANCELLED trip.
 */
export async function readShipperDelivery(
  db: Db,
  deliveryId: string,
  shipperId: string,
  now: Date,
): Promise<OwnDeliveryDetail | undefined> {
  const row = await db.deliveries.findFirst({
    where: {
      id: deliveryId,
      claim_id: null,
      assigned_delivery_staff_id: shipperId,
    },
    select: {
      ...DELIVERY_DETAILS,
      failed_at: true,
      failure_reason: true,
      handover_sessions: {
        select: {
          id: true,
          handover_type: true,
          status: true,
          expires_at: true,
          verified_at: true,
        },
      },
      handover_records: {
        select: {
          id: true,
          completed_at: true,
          handed_over_items_snapshot_json: true,
        },
      },
      delivery_trip_stops: {
        where: { removed_at: null },
        select: {
          trip_id: true,
          stop_sequence: true,
          trip: { select: { shipper_user_id: true, status: true } },
        },
        take: 1,
      },
    },
  });
  if (!row) return undefined;
  const stop = row.delivery_trip_stops[0];
  if (
    stop &&
    (stop.trip.shipper_user_id !== shipperId ||
      ['DRAFT', 'CANCELLED'].includes(stop.trip.status))
  )
    return undefined;

  const events = await db.fulfillment_events.findMany({
    where: {
      OR: [
        {
          delivery_id: row.id,
          OR: Object.keys(DELIVERY_COMMANDS).map((prefix) => ({
            dedupe_key: { startsWith: `${prefix}:${row.id}:` },
          })),
        },
        ...(stop
          ? [{ dedupe_key: { startsWith: `${TRIP_COMMAND}:${stop.trip_id}:` } }]
          : []),
      ],
    },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      event_type: true,
      dedupe_key: true,
      payload_json: true,
      created_at: true,
      processed_at: true,
    },
  });

  const appliedRequests: AppliedDeliveryRequest[] = [];
  let scan: (typeof events)[number] | undefined;
  let report: (typeof events)[number] | undefined;
  let failureNote: string | undefined;
  for (const event of events) {
    const payload = jsonObject(event.payload_json);
    const prefix = event.dedupe_key.slice(0, event.dedupe_key.indexOf(':'));
    const requestId = event.dedupe_key.slice(
      event.dedupe_key.lastIndexOf(':') + 1,
    );
    if (prefix === 'delivery-failed') failureNote = text(payload?.note);
    if (payload?.actorId !== shipperId) continue;
    let action: string | undefined;
    if (prefix === 'delivery-custody') {
      action = text(payload.action);
      if (!action || !SHIPPER_CUSTODY_ACTIONS.includes(action)) continue;
      if (stop && payload.tripId === stop.trip_id) {
        if (action === 'STAFF_RECEIVE') scan = event;
        else report = event;
      }
    } else if (prefix === TRIP_COMMAND) {
      action = text(payload.action);
      if (!action || !SHIPPER_TRIP_ACTIONS.includes(action)) continue;
    } else if (prefix in DELIVERY_COMMANDS) {
      action = DELIVERY_COMMANDS[prefix as keyof typeof DELIVERY_COMMANDS];
    }
    if (!action) continue;
    appliedRequests.push({
      action: action as OwnDeliveryAppliedAction,
      requestId,
      appliedAt: (prefix === 'delivery-custody'
        ? event.created_at
        : (event.processed_at ?? event.created_at)
      ).toISOString(),
    });
  }

  const assigned = toDelivery(row);
  const session =
    row.handover_sessions?.handover_type === 'SALE_DELIVERY'
      ? row.handover_sessions
      : undefined;
  const receipt = row.handover_records;
  const proof = jsonObject(receipt?.handed_over_items_snapshot_json);
  return {
    delivery: {
      deliveryId: row.id,
      orderId: row.order_id,
      attemptNo: row.attempt_no,
      status: row.status,
      tripId: stop?.trip_id,
      stopSequence: stop?.stop_sequence,
      window: assigned.summary.window,
      recipient: assigned.recipient,
      address: assigned.address,
    },
    custody: toCustody(scan, report),
    handoverSession: session && {
      sessionId: session.id,
      status:
        session.status === 'CREATED' && session.expires_at <= now
          ? 'EXPIRED'
          : session.status,
      verifiedAt: session.verified_at?.toISOString(),
      expiresAt: session.expires_at.toISOString(),
    },
    handover: receipt
      ? {
          handoverRecordId: receipt.id,
          completedAt: receipt.completed_at.toISOString(),
          actualRecipientName: text(proof?.actualRecipientName),
          actualRecipientRelation: text(proof?.actualRecipientRelation),
        }
      : undefined,
    failure:
      row.failed_at && row.failure_reason
        ? {
            failedAt: row.failed_at.toISOString(),
            reasonCode: row.failure_reason,
            note: failureNote,
          }
        : undefined,
    appliedRequests,
  };
}

function toCustody(
  scan: { payload_json: Prisma.JsonValue; created_at: Date } | undefined,
  report: { id: string; payload_json: Prisma.JsonValue } | undefined,
): OwnDeliveryCustody | undefined {
  const source = jsonObject((scan ?? report)?.payload_json);
  if (!source) return undefined;
  const reported = jsonObject(report?.payload_json);
  return {
    scannedAt: scan?.created_at.toISOString(),
    packageCode: text(source.packageCode) ?? '',
    sealCode: text(source.sealCode) ?? '',
    condition: text(source.condition) ?? '',
    exceptionId: report?.id,
    recoveryId: text(reported?.recoveryId),
  };
}

/**
 * M7 R3 dashboard flags per stop: the package was scanned (STAFF_RECEIVE) on this trip, the
 * current QR session is VERIFIED, and the delivery has a handover record.
 */
export async function readStopProgress(
  db: Db,
  stops: readonly { deliveryId: string; tripId: string }[],
) {
  const progress = new Map<
    string,
    { scanned: boolean; sessionVerified: boolean; hasHandoverRecord: boolean }
  >();
  if (!stops.length) return progress;
  const deliveryIds = [...new Set(stops.map(({ deliveryId }) => deliveryId))];
  const [rows, scans] = await Promise.all([
    db.deliveries.findMany({
      where: { id: { in: deliveryIds } },
      select: {
        id: true,
        handover_record_id: true,
        handover_sessions: { select: { status: true } },
      },
    }),
    db.fulfillment_events.findMany({
      where: { delivery_id: { in: deliveryIds }, event_type: 'STAFF_RECEIVE' },
      select: { delivery_id: true, payload_json: true },
    }),
  ]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const { deliveryId, tripId } of stops) {
    const row = byId.get(deliveryId);
    progress.set(`${tripId}:${deliveryId}`, {
      scanned: scans.some(
        (scan) =>
          scan.delivery_id === deliveryId &&
          jsonObject(scan.payload_json)?.tripId === tripId,
      ),
      sessionVerified: row?.handover_sessions?.status === 'VERIFIED',
      hasHandoverRecord: Boolean(row?.handover_record_id),
    });
  }
  return progress;
}

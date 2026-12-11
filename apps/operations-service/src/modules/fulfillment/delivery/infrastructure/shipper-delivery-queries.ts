import type {
  AppliedDeliveryRequest,
  OwnDeliveryAppliedAction,
  OwnDeliveryAppointment,
  OwnDeliveryArea,
  OwnDeliveryCustody,
  OwnDeliveryCustodyEvent,
  OwnDeliveryCustodyEventType,
  OwnDeliveryTimelineEvent,
  OwnDeliveryTimelineType,
  OwnDeliveryHistoryTrip,
  OwnDeliveryReturnReceipt,
  ShipperEligibility,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import type {
  ShipperDeliveryRecord,
  ShipperHistoryQuery,
} from '../application/delivery-trip.repository';
import {
  canCompleteDelivery,
  redeliveryFeeState,
  verificationExpiresAt,
} from '../application/shipper-read-rules';
import {
  handoverChecks,
  pickupEligibility,
  type HandoverChecks,
} from '../application/shipper-eligibility';
import { DELIVERY_VERIFICATION_MS } from '../application/delivery-handover.repository';
import {
  bookingBelongsTo,
  isRedeliveryAttempt,
} from '../../shared/delivery-attempts/delivery-attempts';
import {
  DELIVERY_DETAILS,
  toDelivery,
  toDeliveryWindow,
} from './prisma-delivery.repository';

/** Dedupe-key prefixes of the shipper's per-delivery commands (`<prefix>:<deliveryId>:<requestId>`). */
const DELIVERY_COMMANDS = {
  'delivery-custody': undefined,
  'delivery-qr-verified': 'VERIFY_RECIPIENT',
  'delivery-completed': 'COMPLETE_DELIVERY',
  'delivery-failed': 'REPORT_FAILED',
} as const satisfies Record<string, OwnDeliveryAppliedAction | undefined>;
const TRIP_COMMAND = 'delivery-trip-action';
/** D-GAP-04: custody events the shipper may see on the delivery's current trip. */
const LOGGED_CUSTODY_EVENTS: readonly string[] = [
  'STORE_RELEASE',
  'STAFF_RECEIVE',
  'DISPATCH_EXCEPTION',
  'STORE_RETURN_RECEIVE',
] satisfies readonly OwnDeliveryCustodyEventType[];
const SHIPPER_CUSTODY_ACTIONS: readonly string[] = [
  'STAFF_RECEIVE',
  'REPORT_DISPATCH_EXCEPTION',
];
const SHIPPER_TRIP_ACTIONS: readonly string[] = [
  'START_TRIP',
  'REPORT_DELAY',
  'REPORT_INCIDENT',
];
/** The Store custody action that receives a returned package (the return receipt). */
const STORE_RETURN_RECEIVE = 'STORE_RETURN_RECEIVE';

type Db = Pick<
  Prisma.TransactionClient,
  | 'deliveries'
  | 'fulfillment_events'
  | 'handover_sessions'
  | 'appointments'
  | 'design_locks'
>;

/** D-GAP-01: one stop of a PUBLISHED trip, as the write guards see it. */
export interface BlockerKey {
  readonly deliveryId: string;
  readonly tripId: string;
  readonly orderId: string;
}

export interface OpenBlockers {
  /** `${tripId}:${deliveryId}` with a STAFF_RECEIVE on that trip (any actor, as recordCustody). */
  readonly received: ReadonlySet<string>;
  /** `${tripId}:${deliveryId}` with a DISPATCH_EXCEPTION not processed yet. */
  readonly dispatch: ReadonlySet<string>;
  /** Order ids with a HANDOVER_DAMAGE_EXCEPTION not processed yet. */
  readonly handover: ReadonlySet<string>;
}

/**
 * D-GAP-01: the facts behind requireDispatchUnblocked, requireHandoverUnblocked and the
 * already-scanned check, read for many stops at once.
 */
export async function readOpenBlockers(
  db: Pick<Prisma.TransactionClient, 'fulfillment_events'>,
  keys: readonly BlockerKey[],
): Promise<OpenBlockers> {
  if (keys.length === 0) {
    return { received: new Set(), dispatch: new Set(), handover: new Set() };
  }
  const deliveryIds = [...new Set(keys.map(({ deliveryId }) => deliveryId))];
  const orderIds = [...new Set(keys.map(({ orderId }) => orderId))];
  const [custody, recoveries] = await Promise.all([
    db.fulfillment_events.findMany({
      where: {
        delivery_id: { in: deliveryIds },
        OR: [
          { event_type: 'STAFF_RECEIVE' },
          { event_type: 'DISPATCH_EXCEPTION', processed_at: null },
        ],
      },
      select: { delivery_id: true, event_type: true, payload_json: true },
    }),
    db.fulfillment_events.findMany({
      where: {
        order_id: { in: orderIds },
        event_type: 'HANDOVER_DAMAGE_EXCEPTION',
        processed_at: null,
      },
      select: { order_id: true },
    }),
  ]);
  const received = new Set<string>();
  const dispatch = new Set<string>();
  for (const event of custody) {
    const tripId = text(jsonObject(event.payload_json)?.tripId);
    if (!tripId || !event.delivery_id) continue;
    const key = `${tripId}:${event.delivery_id}`;
    if (event.event_type === 'STAFF_RECEIVE') received.add(key);
    else dispatch.add(key);
  }
  return {
    received,
    dispatch,
    handover: new Set(
      recoveries.flatMap(({ order_id }) => (order_id ? [order_id] : [])),
    ),
  };
}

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

/** D-PRIV: ward, district and city of a saved address; never the street. */
export function readArea(raw: Prisma.JsonValue): OwnDeliveryArea {
  const address = jsonObject(raw);
  return {
    city: text(address?.city),
    ward: text(address?.ward),
    district: text(address?.district),
  };
}

function toReceipt(event: {
  id: string;
  created_at: Date;
}): OwnDeliveryReturnReceipt {
  return { receiptId: event.id, receivedAt: event.created_at.toISOString() };
}

/**
 * M7 R3 / Plan C: one delivery as its currently assigned shipper sees it, with what their own
 * writes left on it. Undefined when the delivery is not assigned to `shipperId`, is a claim
 * delivery, or sits on a trip of another shipper or on a DRAFT or CANCELLED trip.
 *
 * D-PRIV: once the current trip is CLOSED the recipient, the detailed address and the actual
 * recipient name are left out; ward, district and city stay. No coordinates are ever returned.
 */
export async function readShipperDelivery(
  db: Db,
  deliveryId: string,
  shipperId: string,
  now: Date,
): Promise<ShipperDeliveryRecord | undefined> {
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
      adjustment_amount: true,
      handover_sessions: {
        select: {
          id: true,
          handover_type: true,
          status: true,
          expires_at: true,
          verified_at: true,
          verified_via: true,
          verified_by_user_id: true,
          appointment_id: true,
        },
      },
      handover_records: {
        select: {
          id: true,
          completed_at: true,
          handed_over_items_snapshot_json: true,
        },
      },
      // D-S6: the attempt this one replaces and the attempt that replaced it.
      deliveries: {
        select: {
          id: true,
          attempt_no: true,
          status: true,
          failure_reason: true,
        },
      },
      other_deliveries: {
        where: { claim_id: null },
        orderBy: { attempt_no: 'desc' },
        take: 1,
        select: { id: true },
      },
      delivery_trip_stops: {
        where: { removed_at: null },
        select: {
          trip_id: true,
          stop_sequence: true,
          package_code: true,
          seal_code: true,
          trip: {
            select: {
              shipper_user_id: true,
              status: true,
              started_at: true,
              closed_at: true,
            },
          },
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
          ? [
              {
                dedupe_key: { startsWith: `${TRIP_COMMAND}:${stop.trip_id}:` },
              },
              // DEL-BE-03: the Manager's operational return of this attempt.
              {
                delivery_id: row.id,
                event_type: 'DELIVERY_OPERATIONAL_RETURN',
              },
            ]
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
  let returnReceipt: (typeof events)[number] | undefined;
  let release: (typeof events)[number] | undefined;
  const logged: (typeof events)[number][] = [];
  let failureNote: string | undefined;
  for (const event of events) {
    const payload = jsonObject(event.payload_json);
    const prefix = event.dedupe_key.slice(0, event.dedupe_key.indexOf(':'));
    const requestId = event.dedupe_key.slice(
      event.dedupe_key.lastIndexOf(':') + 1,
    );
    if (prefix === 'delivery-failed') failureNote = text(payload?.note);
    // D-S7/S8: the Store receipt of this attempt on its current trip (a Store write).
    if (
      prefix === 'delivery-custody' &&
      event.event_type === STORE_RETURN_RECEIVE &&
      stop &&
      payload?.tripId === stop.trip_id
    )
      returnReceipt = event;
    // D-GAP-04: every custody event of this attempt on its current trip, whoever recorded it.
    if (
      prefix === 'delivery-custody' &&
      stop &&
      payload?.tripId === stop.trip_id &&
      LOGGED_CUSTODY_EVENTS.includes(event.event_type)
    ) {
      logged.push(event);
      if (event.event_type === 'STORE_RELEASE') release = event;
    }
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

  const session =
    row.handover_sessions?.handover_type === 'SALE_DELIVERY'
      ? row.handover_sessions
      : undefined;
  const appointment = await readAppointment(db, row, session?.appointment_id);
  const amountDue = row.adjustment_amount.toNumber();
  const redeliveryFee = redeliveryFeeState({
    attemptNo: row.attempt_no,
    amountDue,
    paidInTime:
      isRedeliveryAttempt(row.attempt_no) && amountDue > 0 && appointment
        ? await isPaymentGatePaid(db, appointment.appointmentId)
        : false,
  });
  const lock = await db.design_locks.findFirst({
    where: { order_id: row.order_id, status: 'ACTIVE' },
    select: { design_lock_items: { select: { ring_item_id: true } } },
  });

  const receipt = row.handover_records;
  const proof = jsonObject(receipt?.handed_over_items_snapshot_json);
  const window = toDeliveryWindow(row);
  const piiHidden = stop?.trip.status === 'CLOSED';
  // D-GAP-01: only a PUBLISHED trip still has a package to receive.
  // DEL-BE-01: the QR and handover checks while the trip is still open.
  let pickup: ShipperEligibility | undefined;
  let checks: HandoverChecks | undefined;
  if (stop && ['PUBLISHED', 'IN_PROGRESS'].includes(stop.trip.status)) {
    const blockers = await readOpenBlockers(db, [
      { deliveryId: row.id, tripId: stop.trip_id, orderId: row.order_id },
    ]);
    const key = `${stop.trip_id}:${row.id}`;
    const dispatchOpen = blockers.dispatch.has(key);
    const handoverOpen = blockers.handover.has(row.order_id);
    if (stop.trip.status === 'PUBLISHED')
      pickup = pickupEligibility({
        deliveryStatus: row.status,
        scanned: blockers.received.has(key),
        dispatchOpen,
        handoverOpen,
      });
    checks = handoverChecks(
      {
        tripStatus: stop.trip.status,
        deliveryStatus: row.status,
        handedOver: Boolean(row.handover_records),
        session: session && {
          status: session.status,
          expiresAt: session.expires_at,
          verifiedAt: session.verified_at ?? undefined,
          verifiedVia: session.verified_via ?? undefined,
          verifiedByShipper: session.verified_by_user_id === shipperId,
        },
        appointmentValid:
          appointment?.status === 'SCHEDULED' &&
          appointment.date === row.scheduled_date?.toISOString().slice(0, 10),
        redeliveryFeeUnpaid: redeliveryFee === 'UNPAID',
        dispatchOpen,
        handoverOpen,
        now,
      },
      DELIVERY_VERIFICATION_MS,
    );
  }
  const assigned = piiHidden ? undefined : toDelivery(row);
  const previous = row.deliveries;
  return {
    delivery: {
      deliveryId: row.id,
      orderId: row.order_id,
      attemptNo: row.attempt_no,
      status: row.status,
      tripId: stop?.trip_id,
      stopSequence: stop?.stop_sequence,
      window,
      recipient: assigned?.recipient,
      address: assigned?.address,
      area: readArea(row.address_snapshot_json),
      piiHidden,
      ...(pickup ? { pickupEligibility: pickup } : {}),
    },
    custody: toCustody(
      scan,
      report,
      release,
      stop && { packageCode: stop.package_code, sealCode: stop.seal_code },
      logged,
    ),
    handoverSession: session && {
      sessionId: session.id,
      status:
        session.status === 'CREATED' && session.expires_at <= now
          ? 'EXPIRED'
          : session.status,
      verifiedAt: session.verified_at?.toISOString(),
      expiresAt: session.expires_at.toISOString(),
      verificationExpiresAt: session.verified_at
        ? verificationExpiresAt(session.verified_at).toISOString()
        : undefined,
      canComplete: canCompleteDelivery({
        sessionStatus: session.status,
        verifiedAt: session.verified_at ?? undefined,
        verifiedVia: session.verified_via ?? undefined,
        verifiedByShipper: session.verified_by_user_id === shipperId,
        deliveryStatus: row.status,
        tripStatus: stop?.trip.status,
        hasHandoverRecord: Boolean(receipt),
        redeliveryFee,
        now,
      }),
    },
    handover: receipt
      ? {
          handoverRecordId: receipt.id,
          completedAt: receipt.completed_at.toISOString(),
          actualRecipientName: piiHidden
            ? undefined
            : text(proof?.actualRecipientName),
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
    previousAttempt: previous
      ? {
          deliveryId: previous.id,
          attemptNo: previous.attempt_no,
          status: previous.status,
          failureReason: previous.failure_reason ?? undefined,
        }
      : undefined,
    nextDeliveryId: row.other_deliveries[0]?.id,
    appointment: appointment && {
      ...appointment,
      window: window?.date === appointment.date ? window : undefined,
    },
    redeliveryFee,
    returnReceipt: returnReceipt && toReceipt(returnReceipt),
    ringItemIds: (lock?.design_lock_items ?? [])
      .map((item) => item.ring_item_id)
      .sort(),
    ...(checks && { handoverChecks: checks }),
    timeline: stop
      ? buildTimeline({
          logged,
          tripId: stop.trip_id,
          operationalReturns: events.filter(
            (event) =>
              event.event_type === 'DELIVERY_OPERATIONAL_RETURN' &&
              jsonObject(event.payload_json)?.tripId === stop.trip_id,
          ),
          startedAt: stop.trip.started_at ?? undefined,
          closedAt: stop.trip.closed_at ?? undefined,
          verifiedAt: session?.verified_at ?? undefined,
          handedOverAt: receipt?.completed_at,
          failedAt: row.failed_at ?? undefined,
        })
      : [],
  };
}

const LOGGED_ACTORS: Record<string, OwnDeliveryTimelineEvent['actorRole']> = {
  STORE_RELEASE: 'STORE',
  STAFF_RECEIVE: 'SHIPPER',
  STORE_RETURN_RECEIVE: 'STORE',
};

/**
 * DEL-BE-03: milestones that really happened to this attempt on its current trip, oldest first.
 * Nothing is inferred: a missing record leaves its milestone out.
 */
function buildTimeline(input: {
  logged: readonly CustodyEventRow[];
  tripId: string;
  operationalReturns: readonly { created_at: Date }[];
  startedAt?: Date;
  closedAt?: Date;
  verifiedAt?: Date;
  handedOverAt?: Date;
  failedAt?: Date;
}): OwnDeliveryTimelineEvent[] {
  const timeline: {
    type: OwnDeliveryTimelineType;
    at: Date;
    actorRole?: OwnDeliveryTimelineEvent['actorRole'];
  }[] = [];
  for (const event of input.logged) {
    const payload = jsonObject(event.payload_json);
    const actorRole =
      event.event_type === 'DISPATCH_EXCEPTION'
        ? payload?.reporterScope === 'SHIPPER'
          ? 'SHIPPER'
          : payload?.reporterScope === 'STORE'
            ? 'STORE'
            : undefined
        : LOGGED_ACTORS[event.event_type];
    timeline.push({
      type: event.event_type as OwnDeliveryTimelineType,
      at: event.created_at,
      ...(actorRole && { actorRole }),
    });
  }
  if (input.startedAt)
    timeline.push({
      type: 'TRIP_STARTED',
      at: input.startedAt,
      actorRole: 'SHIPPER',
    });
  if (input.verifiedAt)
    timeline.push({
      type: 'QR_VERIFIED',
      at: input.verifiedAt,
      actorRole: 'SHIPPER',
    });
  if (input.handedOverAt)
    timeline.push({
      type: 'HANDED_OVER',
      at: input.handedOverAt,
      actorRole: 'SHIPPER',
    });
  if (input.failedAt)
    timeline.push({
      type: 'DELIVERY_FAILED',
      at: input.failedAt,
      actorRole: 'SHIPPER',
    });
  for (const event of input.operationalReturns)
    timeline.push({
      type: 'OPERATIONAL_RETURN',
      at: event.created_at,
      actorRole: 'MANAGER',
    });
  if (input.closedAt)
    timeline.push({ type: 'TRIP_CLOSED', at: input.closedAt });
  return timeline
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map(({ at, ...rest }) => ({ ...rest, at: at.toISOString() }));
}

/**
 * D-S6: the appointment the attempt is booked on: the one its QR session was issued for, else
 * the order's SCHEDULED delivery appointment when it belongs to this attempt (a redelivery's
 * booking names it in `redeliveryId`; a first attempt's booking names no redelivery).
 */
async function readAppointment(
  db: Pick<Db, 'appointments'>,
  row: { id: string; order_id: string; attempt_no: number },
  sessionAppointmentId: string | null | undefined,
): Promise<Omit<OwnDeliveryAppointment, 'window'> | undefined> {
  const select = {
    id: true,
    scheduled_date: true,
    status: true,
    delivery_snapshot_json: true,
  } as const;
  let appointment = sessionAppointmentId
    ? await db.appointments.findUnique({
        where: { id: sessionAppointmentId },
        select,
      })
    : await db.appointments.findFirst({
        where: {
          order_id: row.order_id,
          mode: 'DELIVERY',
          status: 'SCHEDULED',
        },
        select,
      });
  if (
    appointment &&
    !sessionAppointmentId &&
    !bookingBelongsTo(appointment.delivery_snapshot_json, {
      id: row.id,
      attemptNo: row.attempt_no,
    })
  )
    appointment = null;
  return appointment
    ? {
        appointmentId: appointment.id,
        date: appointment.scheduled_date.toISOString().slice(0, 10),
        status: appointment.status,
      }
    : undefined;
}

/** The booking's payment gate (DELIVERY_PAYMENT_CUTOFF) settled as PAID_IN_TIME. */
async function isPaymentGatePaid(
  db: Pick<Db, 'fulfillment_events'>,
  appointmentId: string,
) {
  const gate = await db.fulfillment_events.findUnique({
    where: { dedupe_key: 'DELIVERY_PAYMENT_CUTOFF:' + appointmentId },
    select: { processed_at: true, payload_json: true },
  });
  return Boolean(
    gate?.processed_at &&
    jsonObject(gate.payload_json)?.outcome === 'PAID_IN_TIME',
  );
}

type CustodyEventRow = {
  id: string;
  event_type: string;
  payload_json: Prisma.JsonValue;
  created_at: Date;
  processed_at: Date | null;
};

/** D-GAP-04: an unprocessed DISPATCH_EXCEPTION is still open (the same rule the writes use). */
function exceptionState(event: CustodyEventRow) {
  return event.processed_at
    ? {
        status: 'RESOLVED' as const,
        resolvedAt: event.processed_at.toISOString(),
      }
    : { status: 'OPEN' as const };
}

function toCustodyEvent(event: CustodyEventRow): OwnDeliveryCustodyEvent {
  const payload = jsonObject(event.payload_json);
  const type = event.event_type as OwnDeliveryCustodyEventType;
  const issueCode = text(payload?.issueCode);
  const condition = text(payload?.condition);
  return {
    type,
    at: event.created_at.toISOString(),
    ...(issueCode && { issueCode }),
    ...(condition && { condition }),
    ...(type === 'DISPATCH_EXCEPTION' && exceptionState(event)),
  };
}

/**
 * Legacy fields (scannedAt, packageCode, sealCode, condition) come from the scan, else from the
 * report, and stay empty until the shipper observed the package. D-GAP-04 adds the manifest codes
 * (`expected`), the scan (`received`), the report (`reported`) and the event log separately, so a
 * reported code is never mistaken for the code received.
 */
function toCustody(
  scan: CustodyEventRow | undefined,
  report: CustodyEventRow | undefined,
  release: CustodyEventRow | undefined,
  expected: { packageCode: string; sealCode: string } | undefined,
  logged: readonly CustodyEventRow[],
): OwnDeliveryCustody | undefined {
  if (!scan && !report && !release && !logged.length) return undefined;
  const source = jsonObject((scan ?? report)?.payload_json);
  const scanned = jsonObject(scan?.payload_json);
  const reported = jsonObject(report?.payload_json);
  const issueCode = text(reported?.issueCode);
  const missing = issueCode === 'MISSING_PACKAGE';
  return {
    scannedAt: scan?.created_at.toISOString(),
    packageCode: text(source?.packageCode) ?? '',
    sealCode: text(source?.sealCode) ?? '',
    condition: text(source?.condition) ?? '',
    exceptionId: report?.id,
    recoveryId: text(reported?.recoveryId),
    releasedAt: release?.created_at.toISOString(),
    ...(expected && { expected }),
    ...(scan && {
      received: {
        packageCode: text(scanned?.packageCode) ?? '',
        sealCode: text(scanned?.sealCode) ?? '',
        condition: text(scanned?.condition) ?? '',
        at: scan.created_at.toISOString(),
      },
    }),
    ...(report && {
      reported: {
        exceptionId: report.id,
        ...(issueCode && { issueCode }),
        ...(!missing && {
          packageCode: text(reported?.packageCode),
          sealCode: text(reported?.sealCode),
        }),
        condition: text(reported?.condition) ?? '',
        at: report.created_at.toISOString(),
        ...exceptionState(report),
      },
    }),
    events: logged.map(toCustodyEvent),
  };
}

export interface StopProgress {
  readonly scanned: boolean;
  readonly sessionVerified: boolean;
  readonly hasHandoverRecord: boolean;
  /** D-S7/S8: the Store receipt of the delivery bound to this trip. */
  readonly returnReceipt?: OwnDeliveryReturnReceipt;
}

/**
 * M7 R3 dashboard flags per stop: the package was scanned (STAFF_RECEIVE) on this trip, the
 * current QR session is VERIFIED, the delivery has a handover record, and (D-S7/S8) the Store
 * received it back (STORE_RETURN_RECEIVE) on this trip.
 */
export async function readStopProgress(
  db: Pick<Db, 'deliveries' | 'fulfillment_events'>,
  stops: readonly { deliveryId: string; tripId: string }[],
) {
  const progress = new Map<string, StopProgress>();
  if (!stops.length) return progress;
  const deliveryIds = [...new Set(stops.map(({ deliveryId }) => deliveryId))];
  const [rows, custody] = await Promise.all([
    db.deliveries.findMany({
      where: { id: { in: deliveryIds } },
      select: {
        id: true,
        handover_record_id: true,
        handover_sessions: { select: { status: true } },
      },
    }),
    db.fulfillment_events.findMany({
      where: {
        delivery_id: { in: deliveryIds },
        event_type: { in: ['STAFF_RECEIVE', STORE_RETURN_RECEIVE] },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        delivery_id: true,
        event_type: true,
        payload_json: true,
        created_at: true,
      },
    }),
  ]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const { deliveryId, tripId } of stops) {
    const row = byId.get(deliveryId);
    const onTrip = (eventType: string) =>
      custody.find(
        (event) =>
          event.delivery_id === deliveryId &&
          event.event_type === eventType &&
          jsonObject(event.payload_json)?.tripId === tripId,
      );
    const received = onTrip(STORE_RETURN_RECEIVE);
    progress.set(`${tripId}:${deliveryId}`, {
      scanned: Boolean(onTrip('STAFF_RECEIVE')),
      sessionVerified: row?.handover_sessions?.status === 'VERIFIED',
      hasHandoverRecord: Boolean(row?.handover_record_id),
      ...(received && { returnReceipt: toReceipt(received) }),
    });
  }
  return progress;
}

/**
 * D-R3: the shipper's own trips dated in the range, newest first. A trip cancelled before it
 * was published was never shown to the shipper (decision Q05) and is left out; DRAFT trips too.
 * A stop removed after publication (requeue, cancellation) is listed with `removed`; a stop
 * removed while the trip was still a draft is not. Customer contact data is never read out:
 * only ward, district and city (D-PRIV).
 */
export async function readShipperHistory(
  db: Pick<Prisma.TransactionClient, 'delivery_trips' | 'fulfillment_events'>,
  query: ShipperHistoryQuery,
): Promise<{ trips: OwnDeliveryHistoryTrip[]; total: number }> {
  const where = {
    shipper_user_id: query.shipperId,
    trip_date: { gte: query.from, lte: query.to },
    OR: [
      { status: { in: ['PUBLISHED', 'IN_PROGRESS', 'CLOSED'] } },
      { status: 'CANCELLED', published_at: { not: null } },
    ],
  } satisfies Prisma.delivery_tripsWhereInput;
  const total = await db.delivery_trips.count({ where });
  const trips = await db.delivery_trips.findMany({
    where,
    orderBy: [{ trip_date: 'desc' }, { id: 'desc' }],
    skip: (query.page - 1) * query.limit,
    take: query.limit,
    include: {
      stops: {
        orderBy: [{ stop_sequence: 'asc' }, { created_at: 'asc' }],
        include: {
          delivery: {
            select: {
              order_id: true,
              attempt_no: true,
              status: true,
              failure_reason: true,
              failed_at: true,
              address_snapshot_json: true,
              handover_records: { select: { id: true, completed_at: true } },
            },
          },
        },
      },
    },
  });
  const visible = trips.map((trip) => ({
    trip,
    stops: trip.stops.filter(
      (stop) =>
        stop.removed_at === null ||
        (trip.published_at !== null && stop.removed_at > trip.published_at),
    ),
  }));
  const deliveryIds = [
    ...new Set(
      visible.flatMap(({ stops }) => stops.map((stop) => stop.delivery_id)),
    ),
  ];
  const receipts = deliveryIds.length
    ? await db.fulfillment_events.findMany({
        where: {
          delivery_id: { in: deliveryIds },
          event_type: STORE_RETURN_RECEIVE,
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          delivery_id: true,
          payload_json: true,
          created_at: true,
        },
      })
    : [];
  return {
    total,
    trips: visible.map(({ trip, stops }) => ({
      tripId: trip.id,
      date: trip.trip_date.toISOString().slice(0, 10),
      status: trip.status,
      publishedAt: trip.published_at?.toISOString(),
      startedAt: trip.started_at?.toISOString(),
      closedAt: trip.closed_at?.toISOString(),
      cancelledAt: trip.cancelled_at?.toISOString(),
      stops: stops.map((stop) => {
        const removed = stop.removed_at !== null;
        const receipt = receipts.find(
          (event) =>
            event.delivery_id === stop.delivery_id &&
            jsonObject(event.payload_json)?.tripId === trip.id,
        );
        return {
          deliveryId: stop.delivery_id,
          orderId: stop.delivery.order_id,
          attemptNo: stop.delivery.attempt_no,
          sequence: stop.stop_sequence,
          packageCode: stop.package_code,
          removed,
          removedAt: stop.removed_at?.toISOString(),
          // After a removal the delivery moved on; its later state is not this trip's.
          status: removed ? undefined : stop.delivery.status,
          failureReason: removed
            ? undefined
            : (stop.delivery.failure_reason ?? undefined),
          returnReceipt: receipt && toReceipt(receipt),
          area: readArea(stop.delivery.address_snapshot_json),
          // DEL-BE-03: outcome times and the handover receipt of this attempt.
          ...(!removed && {
            handedOverAt:
              stop.delivery.handover_records?.completed_at.toISOString(),
            handoverRecordId: stop.delivery.handover_records?.id,
            failedAt: stop.delivery.failed_at?.toISOString(),
          }),
        };
      }),
    })),
  };
}

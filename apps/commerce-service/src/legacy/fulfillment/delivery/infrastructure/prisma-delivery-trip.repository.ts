import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE } from '@app/contracts';
import type {
  DeliveryCustodyResponse,
  DeliveryTripStopSummary,
  DeliveryTripSummary,
  IncidentResolutionPreview,
  RequeueEligibility,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  DELIVERY_FEASIBILITY,
  readDeliveryPoint,
  type DeliveryFeasibility,
  type DeliveryPoint,
} from '../../appointments/application/delivery-feasibility.port';
import { DeliveryQrSigner } from '../application/delivery-qr-signer';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../shared/object-storage/object-storage.port';
import {
  activeHandoverRecovery,
  openHandoverRecovery,
  requireDispatchUnblocked,
  requireHandoverUnblocked,
} from '../../handover/infrastructure/handover-recovery-events';
import { isEvidencePhoto } from '../../shared/evidence-photo/evidence-photo';
import { evaluateRequeueEligibility } from '../application/delivery-trip-rules';
import { incidentProgress } from '../application/incident-progress';
import { bookableCapacity } from '../../shared/operational-settings/operational-settings';
import { SystemConfigurationReader } from '../../../shared/system-configurations/system-configuration.reader';
import {
  bookingBelongsTo,
  countCountedFailures,
  reachesFailedAttemptLimit,
} from '../../shared/delivery-attempts/delivery-attempts';
import { readFailedAttempts } from '../../shared/delivery-attempts/infrastructure/read-failed-attempts';
import { BookingClockRecorder } from '../../shared/booking-clock/infrastructure/booking-clock.recorder';
import {
  isWindowResponseOpen,
  windowResponseDeadline,
} from '../../shared/delivery-window/delivery-window-deadline';
import {
  loadIncidentScope,
  loadRequeueEvidence,
  type RequeueEvidence,
} from './delivery-trip-queries';
import type {
  ActAsShipper,
  DeliveryTripRepository,
  DispatchManifestRecord,
  DraftDeliveryTrip,
  ManagedDeliveryTrip,
  PublishDeliveryTrip,
  QualifiedDeliveryTrip,
  RecordDeliveryCustody,
  SetDraftTripManifest,
  ShipperDashboardQuery,
  ShipperHistoryQuery,
} from '../application/delivery-trip.repository';
import { REQUEST_ID_IN_USE } from '../application/delivery-trip.repository';
import {
  isTripOverdue,
  tripReconciliation,
} from '../application/shipper-read-rules';
import { listAssignedDeliveries } from './prisma-delivery.repository';
import {
  readOpenBlockers,
  readShipperDelivery,
  readShipperHistory,
  readStopProgress,
} from './shipper-delivery-queries';
import {
  pickupEligibility,
  startTripEligibility,
  vietnamDate,
  type StopBlockerFacts,
} from '../application/shipper-eligibility';

export const INCIDENT_SCOPE_CHANGED = 'INCIDENT_SCOPE_CHANGED';

const TRIP_INCLUDE = {
  stops: {
    where: { removed_at: null },
    orderBy: { stop_sequence: 'asc' },
  },
} satisfies Prisma.delivery_tripsInclude;

const CUSTODY_TRANSITIONS = {
  STORE_RELEASE: {
    from: ['ASSIGNED'],
    to: 'READY_FOR_PICKUP',
    trip: 'PUBLISHED',
  },
  // The scan is only recorded (event); the parcel stays READY_FOR_PICKUP until START_TRIP
  // confirms every parcel was scanned and moves them together (picked up and out for delivery).
  STAFF_RECEIVE: {
    from: ['READY_FOR_PICKUP'],
    to: 'READY_FOR_PICKUP',
    trip: 'PUBLISHED',
  },
  STORE_RETURN_RECEIVE: {
    from: ['DELIVERY_FAILED', 'RETURN_TO_STORE'],
    to: 'RETURNED_TO_STORE',
    trip: 'IN_PROGRESS',
  },
};

type TripRow = Prisma.delivery_tripsGetPayload<{
  include: typeof TRIP_INCLUDE;
}>;

type DispatchStop = Prisma.delivery_trip_stopsGetPayload<{
  include: { trip: true; delivery: true };
}>;

function toSummary(trip: TripRow): DeliveryTripSummary {
  return {
    tripId: trip.id,
    date: trip.trip_date.toISOString().slice(0, 10),
    shipperId: trip.shipper_user_id,
    capacity: trip.capacity,
    status: trip.status,
    revision: trip.revision,
    publishedAt: trip.published_at?.toISOString(),
    startedAt: trip.started_at?.toISOString(),
    closedAt: trip.closed_at?.toISOString(),
    stops: trip.stops
      .filter(() => trip.status !== 'CANCELLED')
      .map((stop) => ({
        deliveryId: stop.delivery_id,
        sequence: stop.stop_sequence,
        packageCode: stop.package_code,
        sealCode: stop.seal_code,
        windowStart: stop.window_start?.toISOString(),
        windowEnd: stop.window_end?.toISOString(),
      })),
  };
}

function jsonObject(
  value: Prisma.JsonValue | undefined,
): Prisma.JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
}

/** M7 R2: the response a custody request stored with its dedupe event, when it has one. */
function storedCustodyResponse(
  saved: Prisma.JsonObject,
): DeliveryCustodyResponse | undefined {
  const response = jsonObject(saved.response);
  if (
    typeof response?.deliveryId !== 'string' ||
    typeof response.status !== 'string' ||
    typeof response.recordedAt !== 'string'
  )
    return undefined;
  return {
    deliveryId: response.deliveryId,
    status: response.status,
    recordedAt: response.recordedAt,
    ...(typeof response.exceptionId === 'string' && {
      exceptionId: response.exceptionId,
    }),
    ...(typeof response.recoveryId === 'string' && {
      recoveryId: response.recoveryId,
    }),
    ...(Array.isArray(response.productionExceptionIds) && {
      productionExceptionIds: response.productionExceptionIds.filter(
        (id): id is string => typeof id === 'string',
      ),
    }),
  };
}

function vietnamDay(value: Date) {
  return new Date(value.getTime() + 7 * 60 * 60_000).toISOString().slice(0, 10);
}

function windowNoticeKey(
  tripId: string,
  appointmentId: string,
  stopId: string,
) {
  return `DELIVERY_REMINDER_D1:${tripId}:${appointmentId}:${stopId}`;
}

@Injectable()
export class PrismaDeliveryTripRepository implements DeliveryTripRepository {
  constructor(
    private readonly prisma: LegacyPrismaService,
    @Inject(DELIVERY_FEASIBILITY) private readonly routes: DeliveryFeasibility,
    private readonly qr: DeliveryQrSigner,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
    private readonly clock: BookingClockRecorder,
    private readonly settings: SystemConfigurationReader,
  ) {}

  list(from: Date, to: Date, shipperId?: string) {
    return this.listWith(this.prisma, from, to, shipperId);
  }

  async getShipperDashboard(input: ShipperDashboardQuery) {
    return this.prisma.$transaction(
      async (tx) => {
        // First statement: fixes the snapshot; now() is the transaction start time.
        const [{ now }] = await tx.$queryRaw<
          { now: Date }[]
        >`SELECT now() AS now`;
        const trips = await this.listWith(
          tx,
          input.from,
          input.to,
          input.shipperId,
          now,
        );
        const deliveryIds = trips.flatMap(({ stops }) =>
          (stops ?? []).map(({ deliveryId }) => deliveryId),
        );
        const stopDeliveries = deliveryIds.length
          ? await tx.deliveries.findMany({
              where: { id: { in: deliveryIds } },
              select: {
                id: true,
                order_id: true,
                attempt_no: true,
                status: true,
              },
            })
          : [];
        const byId = new Map(stopDeliveries.map((row) => [row.id, row]));
        const progress = await readStopProgress(
          tx,
          trips.flatMap(({ tripId, stops }) =>
            (stops ?? []).map(({ deliveryId }) => ({ deliveryId, tripId })),
          ),
        );
        const deliveries = await listAssignedDeliveries(
          tx,
          input.shipperId,
          input.assignedOnly,
        );
        // D-GAP-01: the write guards' facts for every stop of a PUBLISHED trip, same snapshot.
        const blockers = await readOpenBlockers(
          tx,
          trips
            .filter(({ status }) => status === 'PUBLISHED')
            .flatMap(({ tripId, stops }) =>
              (stops ?? []).flatMap(({ deliveryId }) => {
                const orderId = byId.get(deliveryId)?.order_id;
                return orderId ? [{ deliveryId, tripId, orderId }] : [];
              }),
            ),
        );
        const today = vietnamDate(now);
        return {
          asOf: now.toISOString(),
          deliveries,
          trips: trips.map((trip) => {
            const published = trip.status === 'PUBLISHED';
            const facts: StopBlockerFacts[] = [];
            const stops = trip.stops?.map((stop) => {
              const delivery = byId.get(stop.deliveryId);
              const key = `${trip.tripId}:${stop.deliveryId}`;
              const fact: StopBlockerFacts = {
                deliveryStatus: delivery?.status,
                scanned: blockers.received.has(key),
                dispatchOpen: blockers.dispatch.has(key),
                handoverOpen: delivery
                  ? blockers.handover.has(delivery.order_id)
                  : false,
              };
              facts.push(fact);
              const eligibility = published
                ? { pickupEligibility: pickupEligibility(fact) }
                : {};
              return delivery
                ? {
                    ...stop,
                    orderId: delivery.order_id,
                    attemptNo: delivery.attempt_no,
                    status: delivery.status,
                    ...progress.get(key),
                    ...eligibility,
                  }
                : { ...stop, ...eligibility };
            });
            return {
              ...trip,
              stops,
              ...(published
                ? {
                    startTripEligibility: startTripEligibility(
                      trip.date === today,
                      facts,
                    ),
                  }
                : {}),
              // D-S7/S8: the same rule CLOSE applies, over the trip's current stops.
              reconciliation: tripReconciliation(
                trip.status,
                (stops ?? []).map((stop) => ({
                  deliveryStatus: stop.status,
                  hasHandoverRecord: stop.hasHandoverRecord === true,
                  returnReceivedOnTrip: stop.returnReceipt !== undefined,
                })),
              ),
            };
          }),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async getShipperDelivery(deliveryId: string, shipperId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        // First statement: fixes the snapshot; now() is the transaction start time.
        const [{ now }] = await tx.$queryRaw<
          { now: Date }[]
        >`SELECT now() AS now`;
        return readShipperDelivery(tx, deliveryId, shipperId, now);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async findDeliveryPoints(
    deliveryIds: readonly string[],
  ): Promise<Map<string, DeliveryPoint>> {
    const points = new Map<string, DeliveryPoint>();
    if (deliveryIds.length === 0) return points;
    const deliveries = await this.prisma.deliveries.findMany({
      where: { id: { in: [...deliveryIds] } },
      select: {
        id: true,
        order_id: true,
        attempt_no: true,
        address_snapshot_json: true,
      },
    });
    const orderIds = [...new Set(deliveries.map(({ order_id }) => order_id))];
    if (orderIds.length === 0) return points;
    // Newest first: an address change rewrites the appointment snapshot, a reschedule may add one.
    const appointments = await this.prisma.appointments.findMany({
      where: {
        order_id: { in: orderIds },
        mode: 'DELIVERY',
        status: { not: 'CANCELLED' },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      select: { order_id: true, delivery_snapshot_json: true },
    });
    for (const delivery of deliveries) {
      // DEL-BE-06: only the newest booking of this attempt counts. When it has no point, the
      // delivery shows none: an older booking (an earlier address or attempt) is never used.
      const booking = appointments.find(
        (appointment) =>
          appointment.order_id === delivery.order_id &&
          bookingBelongsTo(appointment.delivery_snapshot_json, {
            id: delivery.id,
            attemptNo: delivery.attempt_no,
          }),
      );
      const point = readDeliveryPoint(
        booking
          ? booking.delivery_snapshot_json
          : delivery.address_snapshot_json,
      );
      if (point) points.set(delivery.id, point);
    }
    return points;
  }

  listShipperHistory(input: ShipperHistoryQuery) {
    return this.prisma.$transaction((tx) => readShipperHistory(tx, input), {
      isolationLevel: 'RepeatableRead',
    });
  }

  private async listWith(
    client: Pick<
      Prisma.TransactionClient,
      'delivery_trips' | 'fulfillment_events'
    >,
    from: Date,
    to: Date,
    shipperId?: string,
    now = new Date(),
  ): Promise<DeliveryTripSummary[]> {
    const trips = await client.delivery_trips.findMany({
      where: shipperId
        ? {
            shipper_user_id: shipperId,
            // Decision Q05: a shipper never sees a DRAFT (or cancelled) trip.
            status: { notIn: ['CANCELLED', 'DRAFT'] },
            OR: [
              { trip_date: { gte: from, lte: to } },
              // D-OPEN: an earlier trip still holding packages stays listed (read only).
              {
                trip_date: { lt: from },
                status: { in: ['PUBLISHED', 'IN_PROGRESS'] },
              },
            ],
          }
        : { trip_date: { gte: from, lte: to } },
      orderBy: [{ trip_date: 'asc' }, { id: 'asc' }],
      include: TRIP_INCLUDE,
    });
    const today = vietnamDay(now);

    if (!trips.length) return [];
    const events = await client.fulfillment_events.findMany({
      where: {
        OR: trips.map(({ id }) => ({
          payload_json: { path: ['tripId'], equals: id },
        })),
        event_type: {
          in: [
            'REPORT_INCIDENT',
            'DISPATCH_EXCEPTION',
            'DELIVERY_REMINDER_D1',
            'DELIVERY_ETA',
            'DELIVERY_ETA_RECALCULATE',
            // DEL-BE-02: the decision and the Store receipt behind each incident's progress.
            'DELIVERY_OPERATIONAL_RETURN',
            'STORE_RETURN_RECEIVE',
          ],
        },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    const windowAppointmentIds = [
      ...new Set(
        events.flatMap((event) =>
          event.event_type === 'DELIVERY_REMINDER_D1' && event.appointment_id
            ? [event.appointment_id]
            : [],
        ),
      ),
    ];
    const windowResponses = windowAppointmentIds.length
      ? await client.fulfillment_events.findMany({
          where: {
            event_type: 'DELIVERY_WINDOW_RESPONSE',
            appointment_id: { in: windowAppointmentIds },
          },
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        })
      : [];
    return Promise.all(
      trips.map(async (trip) => {
        const summary = toSummary(trip);
        const history = events.filter(
          (event) => jsonObject(event.payload_json)?.tripId === trip.id,
        );
        const source = history.find(
          ({ event_type }) => event_type === 'DELIVERY_ETA_RECALCULATE',
        );
        const requeue = shipperId
          ? undefined
          : await this.readRequeueEligibility(trip, new Date());
        const stops = summary.stops?.map(
          (stop, index): DeliveryTripStopSummary => {
            const stopId = trip.stops[index].id;
            const requeueEligibility = requeue?.get(stop.deliveryId);
            const window = history.find(
              (row) =>
                row.event_type === 'DELIVERY_REMINDER_D1' &&
                jsonObject(row.payload_json)?.stopId === stopId,
            );
            const windowDetails = jsonObject(window?.payload_json);
            // Newest answer per appointment wins; no answer means the customer agreed.
            const answer = window?.appointment_id
              ? windowResponses.find(
                  (row) => row.appointment_id === window.appointment_id,
                )
              : undefined;
            const answerDetails = jsonObject(answer?.payload_json);
            const eta =
              trip.status === 'IN_PROGRESS' &&
              history.find(
                (row) =>
                  row.event_type === 'DELIVERY_ETA' &&
                  jsonObject(row.payload_json)?.stopId === stopId &&
                  jsonObject(row.payload_json)?.sourceId === source?.id,
              );
            const arrival = eta
              ? jsonObject(eta.payload_json)?.estimatedArrivalAt
              : undefined;
            return {
              ...stop,
              ...(requeueEligibility && { requeueEligibility }),
              ...(window && {
                windowEmailStatus: windowDetails?.sentAt
                  ? 'SENT'
                  : windowDetails?.emailFailed
                    ? 'FAILED'
                    : 'PENDING',
              }),
              ...(answer &&
                answerDetails &&
                typeof answerDetails.requestId === 'string' &&
                (answerDetails.response === 'OK' ||
                  answerDetails.response === 'NOT_AVAILABLE') && {
                  windowResponse: {
                    requestId: answerDetails.requestId,
                    appointmentId: answer.appointment_id ?? '',
                    response: answerDetails.response,
                    note:
                      typeof answerDetails.note === 'string'
                        ? answerDetails.note
                        : undefined,
                    respondedAt: answer.created_at.toISOString(),
                  },
                }),
              ...(eta &&
                typeof arrival === 'string' && {
                  estimatedArrivalAt: arrival,
                  etaUpdatedAt: eta.created_at.toISOString(),
                }),
            };
          },
        );
        const receipts = new Map<string, Date>();
        for (const row of history)
          if (
            row.event_type === 'STORE_RETURN_RECEIVE' &&
            row.delivery_id &&
            !receipts.has(row.delivery_id)
          )
            receipts.set(row.delivery_id, row.created_at);
        const incidents = await Promise.all(
          history
            .filter((event) =>
              ['REPORT_INCIDENT', 'DISPATCH_EXCEPTION'].includes(
                event.event_type,
              ),
            )
            .map(async (row) => {
              const saved = jsonObject(row.payload_json);
              const note = saved?.reason ?? saved?.note;
              const evidence = jsonObject(saved?.evidence);
              const evidenceUrl =
                !shipperId &&
                typeof evidence?.key === 'string' &&
                typeof evidence?.contentType === 'string'
                  ? (
                      await this.storage
                        .presignGet(evidence.key, {
                          contentType: evidence.contentType,
                          expiresInSeconds: 300,
                        })
                        .catch(() => undefined)
                    )?.url
                  : undefined;
              return {
                incidentId: row.id,
                type: row.event_type,
                deliveryId: row.delivery_id ?? undefined,
                reason: typeof note === 'string' ? note : undefined,
                reportedAt: row.created_at.toISOString(),
                evidenceUrl,
                issueCode:
                  typeof saved?.issueCode === 'string'
                    ? saved.issueCode
                    : undefined,
                recoveryId:
                  !shipperId && typeof saved?.recoveryId === 'string'
                    ? saved.recoveryId
                    : undefined,
                productionExceptionIds:
                  !shipperId && Array.isArray(saved?.productionExceptionIds)
                    ? saved.productionExceptionIds.filter(
                        (id) => typeof id === 'string',
                      )
                    : undefined,
                ringItemIds:
                  !shipperId &&
                  typeof saved?.ringItemIdsKey === 'string' &&
                  saved.ringItemIdsKey.length
                    ? saved.ringItemIdsKey.split(',')
                    : undefined,
                ...incidentProgress({
                  type: row.event_type,
                  processedAt: row.processed_at ?? undefined,
                  returns: history.flatMap((event) =>
                    event.event_type === 'DELIVERY_OPERATIONAL_RETURN' &&
                    event.delivery_id &&
                    jsonObject(event.payload_json)?.incidentId === row.id
                      ? [
                          {
                            deliveryId: event.delivery_id,
                            at: event.created_at,
                          },
                        ]
                      : [],
                  ),
                  receipts,
                }),
              };
            }),
        );
        return {
          ...summary,
          stops,
          incidents,
          ...(shipperId && {
            overdue: isTripOverdue(trip.status, summary.date, today),
          }),
        };
      }),
    );
  }

  /** Same rule as REQUEUE_DELIVERY, evaluated per stop for the staff trip read. */
  private async readRequeueEligibility(
    trip: TripRow,
    now: Date,
  ): Promise<Map<string, RequeueEligibility>> {
    const result = new Map<string, RequeueEligibility>();
    if (!trip.stops.length || trip.status === 'CANCELLED') return result;
    const tripDate = trip.trip_date.toISOString().slice(0, 10);
    const today = vietnamDay(now);
    const deliveryIds = trip.stops.map((stop) => stop.delivery_id);
    const closed = trip.status === 'CLOSED';
    const [deliveries, evidence] = closed
      ? await Promise.all([
          this.prisma.deliveries.findMany({
            where: { id: { in: deliveryIds } },
            select: { id: true, order_id: true, status: true },
          }),
          loadRequeueEvidence(this.prisma, trip.id, deliveryIds),
        ])
      : [[], new Map<string, RequeueEvidence>()];
    const blocked = new Set<string>();
    for (const orderId of new Set(deliveries.map((row) => row.order_id))) {
      if (await activeHandoverRecovery(this.prisma, orderId))
        blocked.add(orderId);
    }
    for (const stop of trip.stops) {
      const delivery = deliveries.find((row) => row.id === stop.delivery_id);
      const proof = evidence.get(stop.delivery_id);
      result.set(
        stop.delivery_id,
        evaluateRequeueEligibility({
          tripStatus: trip.status,
          tripDate,
          today,
          deliveryStatus: delivery?.status ?? '',
          operationalReturnAt: proof?.operationalReturnAt,
          storeReceivedAt: proof?.storeReceivedAt,
          handoverBlocked: delivery ? blocked.has(delivery.order_id) : false,
        }),
      );
    }
    return result;
  }

  async previewIncidentResolution(
    tripId: string,
    incidentId: string,
  ): Promise<IncidentResolutionPreview> {
    const trip = await this.prisma.delivery_trips.findUnique({
      where: { id: tripId },
      include: TRIP_INCLUDE,
    });
    if (!trip) throw new NotFoundException('Delivery trip not found');
    if (!['IN_PROGRESS', 'PUBLISHED'].includes(trip.status))
      throw new ConflictException('An active trip incident is required');
    const scope = await loadIncidentScope(this.prisma, trip, incidentId);
    if (
      scope.incident.eventType === 'DISPATCH_EXCEPTION' &&
      scope.incident.processedAt
    )
      throw new ConflictException(
        'The dispatch exception has already been cleared',
      );
    return {
      tripId: trip.id,
      incidentId: scope.incident.id,
      deliveries: [...scope.deliveries]
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .map((row) => ({
          deliveryId: row.id,
          orderId: row.orderId,
          status: row.status,
          action: 'RETURN_TO_STORE' as const,
        })),
      revokedQrSessions: [...scope.sessions]
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .map((session) => ({
          sessionId: session.id,
          deliveryId: session.deliveryId,
          status: session.status,
        })),
      scopeToken: scope.scopeToken,
    };
  }

  async getDispatchManifest(tripId: string): Promise<DispatchManifestRecord> {
    const trip = await this.prisma.delivery_trips.findUnique({
      where: { id: tripId },
      include: {
        stops: {
          where: { removed_at: null },
          orderBy: { stop_sequence: 'asc' },
          include: { delivery: { select: { order_id: true, status: true } } },
        },
      },
    });
    if (!trip) throw new NotFoundException('Delivery trip not found');
    const locks = trip.stops.length
      ? await this.prisma.design_locks.findMany({
          where: {
            order_id: {
              in: [
                ...new Set(trip.stops.map((stop) => stop.delivery.order_id)),
              ],
            },
            status: 'ACTIVE',
          },
          select: {
            order_id: true,
            design_lock_items: { select: { ring_item_id: true } },
          },
        })
      : [];
    const ringsByOrder = new Map(
      locks.map((lock) => [
        lock.order_id,
        lock.design_lock_items.map((item) => item.ring_item_id).sort(),
      ]),
    );
    return {
      tripId: trip.id,
      date: trip.trip_date.toISOString().slice(0, 10),
      status: trip.status,
      stops: trip.stops.map((stop) => ({
        deliveryId: stop.delivery_id,
        orderId: stop.delivery.order_id,
        sequence: stop.stop_sequence,
        packageCode: stop.package_code,
        sealCode: stop.seal_code,
        status: stop.delivery.status,
        ringItemIds: ringsByOrder.get(stop.delivery.order_id) ?? [],
      })),
    };
  }

  async getPublicationContext(tripId: string) {
    const trip = await this.prisma.delivery_trips.findUnique({
      where: { id: tripId },
      include: {
        stops: {
          where: { removed_at: null },
          orderBy: { stop_sequence: 'asc' },
          include: { delivery: { select: { order_id: true } } },
        },
      },
    });
    if (!trip) throw new NotFoundException('Delivery trip not found');
    return {
      trip: toSummary(trip),
      orderIds: trip.stops.map((stop) => stop.delivery.order_id),
    };
  }

  async getAutomaticTripPlanInput(tripId: string) {
    const trip = await this.prisma.delivery_trips.findUnique({
      where: { id: tripId },
      select: { trip_date: true },
    });
    if (!trip) throw new NotFoundException('Delivery trip not found');
    const [roster, candidates] = await Promise.all([
      this.prisma.delivery_trips.findMany({
        where: {
          trip_date: trip.trip_date,
          status: 'DRAFT',
          stops: { none: { removed_at: null } },
        },
        select: { id: true, capacity: true },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.$queryRaw<
        { orderId: string; deliveryId: string | null; snapshot: unknown }[]
      >`
        SELECT slot.order_id AS "orderId", latest.id AS "deliveryId", slot.delivery_snapshot_json AS snapshot
        FROM fulfillment.appointments slot
        JOIN fulfillment.fulfillment_events gate ON gate.appointment_id = slot.id
          AND gate.event_type = 'DELIVERY_PAYMENT_CUTOFF' AND gate.processed_at IS NOT NULL
          AND gate.payload_json->>'outcome' = 'PAID_IN_TIME'
        LEFT JOIN LATERAL (
          SELECT attempts.id, attempts.status FROM fulfillment.deliveries attempts
          WHERE attempts.order_id = slot.order_id AND attempts.claim_id IS NULL
          ORDER BY attempts.attempt_no DESC LIMIT 1
        ) latest ON true
        WHERE slot.mode = 'DELIVERY' AND slot.status = 'SCHEDULED'
          AND slot.scheduled_date = ${trip.trip_date.toISOString().slice(0, 10)}::date
          AND (latest.id IS NULL OR latest.status = 'CREATED')
        ORDER BY slot.created_at, slot.id
      `,
    ]);
    return {
      roster: roster.map(({ id, capacity }) => ({ tripId: id, capacity })),
      candidates: candidates.flatMap(({ orderId, deliveryId, snapshot }) => {
        const point = readDeliveryPoint(snapshot);
        return point
          ? [{ orderId, deliveryId: deliveryId ?? undefined, point }]
          : [];
      }),
    };
  }

  async getPreviewCandidates(date: Date) {
    const appointments = await this.prisma.appointments.findMany({
      where: { scheduled_date: date, mode: 'DELIVERY', status: 'SCHEDULED' },
      select: { order_id: true, delivery_snapshot_json: true },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    const withPoint = appointments.map((appointment) => ({
      orderId: appointment.order_id,
      point: readDeliveryPoint(appointment.delivery_snapshot_json),
    }));
    return {
      candidates: withPoint.flatMap(({ orderId, point }) =>
        point ? [{ orderId, point }] : [],
      ),
      missingPinOrderIds: withPoint
        .filter(({ point }) => !point)
        .map(({ orderId }) => orderId),
    };
  }

  async recordCustody(input: RecordDeliveryCustody) {
    const evidence = await this.storeDispatchEvidence(input);
    return this.prisma.$transaction(async (tx) => {
      const reference = await tx.deliveries.findUnique({
        where: { id: input.deliveryId },
        select: { order_id: true },
      });
      if (!reference) throw new NotFoundException('Delivery not found');
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${reference.order_id}::uuid::text, 0))`;
      const bookedStop = await tx.delivery_trip_stops.findFirst({
        where: { delivery_id: input.deliveryId, removed_at: null },
        select: { trip_id: true },
      });
      if (!bookedStop)
        throw new NotFoundException('Delivery is outside an active manifest');
      await tx.$queryRaw`SELECT id FROM fulfillment.delivery_trips WHERE id = ${bookedStop.trip_id}::uuid FOR UPDATE`;
      const stop = await tx.delivery_trip_stops.findFirst({
        where: {
          delivery_id: input.deliveryId,
          trip_id: bookedStop.trip_id,
          removed_at: null,
        },
        include: { trip: true, delivery: true },
      });
      if (!stop || stop.delivery.claim_id)
        throw new NotFoundException(
          'Sales delivery is outside an active manifest',
        );
      if (
        input.action === 'STAFF_RECEIVE' &&
        (stop.trip.shipper_user_id !== input.actorId ||
          stop.delivery.assigned_delivery_staff_id !== input.actorId)
      )
        throw new ForbiddenException(
          'Only the assigned shipper can receive this package',
        );

      const dedupeKey = `delivery-custody:${input.deliveryId}:${input.requestId}`;

      const existing = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: dedupeKey },
      });
      const proof = {
        action: input.action,
        actorId: input.actorId,
        tripRevision: input.expectedRevision,
        packageCode: input.packageCode,
        sealCode: input.sealCode,
        condition: input.condition,
        tripId: stop.trip_id,
      };
      if (input.action === 'REPORT_DISPATCH_EXCEPTION')
        return this.reportDispatchException(
          tx,
          input,
          stop,
          dedupeKey,
          proof,
          existing,
          evidence,
        );
      const transition = CUSTODY_TRANSITIONS[input.action];
      if (existing) {
        const saved = existing.payload_json;
        if (
          saved === null ||
          typeof saved !== 'object' ||
          Array.isArray(saved) ||
          Object.entries(proof).some(([key, value]) => saved[key] !== value)
        )
          throw new ConflictException(REQUEST_ID_IN_USE);
        return (
          storedCustodyResponse(saved) ?? {
            deliveryId: input.deliveryId,
            status: transition.to,
            recordedAt: existing.created_at.toISOString(),
          }
        );
      }
      const sealMatches =
        input.sealCode === stop.seal_code ||
        (input.action === 'STORE_RETURN_RECEIVE' &&
          (await this.isReportedReturnSeal(tx, stop, input.sealCode)));
      if (
        stop.trip.revision !== input.expectedRevision ||
        (stop.trip.status !== transition.trip &&
          !(
            input.action === 'STORE_RETURN_RECEIVE' &&
            stop.trip.status === 'PUBLISHED'
          )) ||
        !transition.from.includes(stop.delivery.status) ||
        input.packageCode !== stop.package_code ||
        !sealMatches ||
        (input.action !== 'STORE_RETURN_RECEIVE' &&
          input.condition !== 'INTACT')
      ) {
        throw new ConflictException(
          'Custody action does not match the current trip, package or seal',
        );
      }
      if (input.action !== 'STORE_RETURN_RECEIVE') {
        await requireHandoverUnblocked(tx, reference.order_id);
        await requireDispatchUnblocked(tx, stop.delivery_id, stop.trip_id);
      }
      if (
        input.action === 'STAFF_RECEIVE' &&
        (await tx.fulfillment_events.findFirst({
          where: {
            delivery_id: stop.delivery_id,
            event_type: 'STAFF_RECEIVE',
            payload_json: { path: ['tripId'], equals: stop.trip_id },
          },
          select: { id: true },
        }))
      )
        throw new ConflictException('The package was already scanned');
      const now = new Date();
      const response = {
        deliveryId: input.deliveryId,
        status: transition.to,
        recordedAt: now.toISOString(),
      };
      if (input.action !== 'STAFF_RECEIVE')
        await tx.deliveries.update({
          where: { id: stop.delivery_id },
          data: { status: transition.to, updated_at: now },
        });
      await tx.fulfillment_events.create({
        data: {
          order_id: reference.order_id,
          delivery_id: stop.delivery_id,
          event_type: input.action,
          dedupe_key: dedupeKey,
          // M7 R2: the response is kept so a retry with this requestId returns it unchanged.
          payload_json: {
            ...proof,
            expectedSealCode: stop.seal_code,
            response,
          },
          created_at: now,
          processed_at: now,
        },
      });
      if (input.action === 'STORE_RETURN_RECEIVE')
        await tx.fulfillment_events.updateMany({
          where: {
            delivery_id: stop.delivery_id,
            event_type: 'DISPATCH_EXCEPTION',
            processed_at: null,
            payload_json: { path: ['tripId'], equals: stop.trip_id },
          },
          data: { processed_at: now },
        });
      if (input.action === 'STORE_RETURN_RECEIVE') {
        // B10: the order goes to Store pickup once it has MAX_COUNTED_FAILED_ATTEMPTS counted
        // failed attempts. A MEMORA-fault failure the Manager has not reviewed yet does not count:
        // the Manager decides it when opening the redelivery.
        const { latestDeliveryId, attempts } = await readFailedAttempts(
          tx,
          reference.order_id,
        );
        const failure = attempts.some(
          ({ deliveryId }) => deliveryId === stop.delivery_id,
        );
        if (
          failure &&
          latestDeliveryId === stop.delivery_id &&
          reachesFailedAttemptLimit(
            countCountedFailures(attempts, latestDeliveryId),
          )
        ) {
          await tx.appointments.updateMany({
            where: {
              order_id: reference.order_id,
              mode: 'DELIVERY',
              status: 'SCHEDULED',
            },
            data: { status: 'CANCELLED' },
          });
          // B11: the switch to Store pickup ends the 30-day clock.
          await this.clock.record(
            tx,
            reference.order_id,
            { type: 'END', reason: 'SWITCHED_TO_PICKUP' },
            now,
          );
          await tx.fulfillment_events.createMany({
            data: ['DELIVERY_PICKUP_PENDING', 'DELIVERY_PICKUP_READY'].map(
              (eventType) => ({
                order_id: reference.order_id,
                delivery_id: stop.delivery_id,
                event_type: eventType,
                dedupe_key: eventType + ':' + stop.delivery_id,
                due_at: now,
              }),
            ),
          });
        }
      }
      return response;
    });
  }

  private async isReportedReturnSeal(
    tx: Prisma.TransactionClient,
    stop: DispatchStop,
    observedSeal: string,
  ) {
    if (stop.delivery.status !== 'RETURN_TO_STORE') return false;
    const events = await tx.fulfillment_events.findMany({
      where: {
        delivery_id: stop.delivery_id,
        event_type: 'DELIVERY_OPERATIONAL_RETURN',
        payload_json: { path: ['tripId'], equals: stop.trip_id },
      },
      select: { payload_json: true },
    });
    const ids = events.flatMap(({ payload_json }) => {
      const id = jsonObject(payload_json)?.incidentId;
      return typeof id === 'string' ? [id] : [];
    });
    const incidents = await tx.fulfillment_events.findMany({
      where: {
        id: { in: ids },
        event_type: 'DISPATCH_EXCEPTION',
        processed_at: null,
      },
      select: { payload_json: true },
    });
    return incidents.some(({ payload_json }) => {
      const report = jsonObject(payload_json);
      return (
        report?.issueCode === 'SEAL_MISMATCH' &&
        report.packageCode === stop.package_code &&
        report.sealCode === observedSeal
      );
    });
  }

  private async storeDispatchEvidence(input: RecordDeliveryCustody) {
    if (!input.evidenceBytes?.length) return undefined;
    const file = Buffer.from(input.evidenceBytes);
    const contentType = input.evidenceContentType;
    if (!isEvidencePhoto(file, contentType))
      throw new BadRequestException(
        'Dispatch evidence must be a JPEG, PNG or WebP up to 3 MB',
      );
    const stop = await this.prisma.delivery_trip_stops.findFirst({
      where: { delivery_id: input.deliveryId, removed_at: null },
      include: { trip: true, delivery: true },
    });
    if (!stop || stop.delivery.claim_id)
      throw new NotFoundException(
        'Sales delivery is outside an active manifest',
      );
    this.assertReporterScope(input, stop);
    const checksum = createHash('sha256').update(file).digest('hex');
    const key = [
      'fulfillment',
      'dispatch-evidence',
      input.deliveryId,
      input.requestId,
      checksum,
    ].join('/');
    await this.storage.putObject(key, file, checksum, contentType);
    return { key, contentType, checksum };
  }

  private assertReporterScope(
    input: RecordDeliveryCustody,
    stop: DispatchStop,
  ) {
    if (input.reporterScope === 'SHIPPER') {
      if (
        stop.trip.shipper_user_id !== input.actorId ||
        stop.delivery.assigned_delivery_staff_id !== input.actorId
      )
        throw new ForbiddenException(
          'Only the assigned shipper may report this delivery exception',
        );
    } else if (input.reporterScope !== 'STORE') {
      throw new ForbiddenException(
        'Dispatch permission is required to report this delivery exception',
      );
    }
  }

  private async reportDispatchException(
    tx: Prisma.TransactionClient,
    input: RecordDeliveryCustody,
    stop: DispatchStop,
    dedupeKey: string,
    custody: Prisma.InputJsonObject,
    existing: {
      id: string;
      payload_json: Prisma.JsonValue;
      created_at: Date;
    } | null,
    evidence?: { key: string; contentType: string; checksum: string },
  ) {
    this.assertReporterScope(input, stop);
    const proof = {
      ...custody,
      issueCode: input.issueCode ?? null,
      note: input.note ?? null,
      reporterScope: input.reporterScope ?? null,
      ringItemIdsKey: input.ringItemIds?.join(',') ?? '',
      evidenceChecksum: evidence?.checksum ?? null,
      ...(evidence && { evidence }),
    };
    if (existing) {
      const saved = jsonObject(existing.payload_json);
      if (
        !saved ||
        Object.entries(proof).some(
          ([key, value]) => key !== 'evidence' && saved[key] !== value,
        )
      )
        throw new ConflictException(REQUEST_ID_IN_USE);
      return (
        storedCustodyResponse(saved) ?? {
          deliveryId: input.deliveryId,
          status: 'DISPATCH_EXCEPTION_RECORDED',
          recordedAt: existing.created_at.toISOString(),
          exceptionId: existing.id,
          recoveryId:
            typeof saved.recoveryId === 'string' ? saved.recoveryId : undefined,
          productionExceptionIds: Array.isArray(saved.productionExceptionIds)
            ? saved.productionExceptionIds.filter(
                (id) => typeof id === 'string',
              )
            : undefined,
        }
      );
    }
    const allowedStatuses =
      input.reporterScope === 'SHIPPER'
        ? ['READY_FOR_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY']
        : [
            'ASSIGNED',
            'READY_FOR_PICKUP',
            'RETURN_TO_STORE',
            'RETURNED_TO_STORE',
          ];
    if (
      stop.trip.revision !== input.expectedRevision ||
      !['PUBLISHED', 'IN_PROGRESS'].includes(stop.trip.status) ||
      !allowedStatuses.includes(stop.delivery.status) ||
      stop.delivery.handover_record_id
    )
      throw new ConflictException(
        'The dispatch exception does not match current custody',
      );
    const isRingIssue =
      input.issueCode === 'RING_MISSING' || input.issueCode === 'RING_DAMAGED';
    if (!isRingIssue)
      await requireDispatchUnblocked(tx, stop.delivery_id, stop.trip_id);
    const now = new Date();
    const reportId = randomUUID();
    const recovery = isRingIssue
      ? await this.openHandoverRecovery(tx, stop, input, reportId, now)
      : undefined;
    const response = {
      deliveryId: input.deliveryId,
      status: 'DISPATCH_EXCEPTION_RECORDED',
      recordedAt: now.toISOString(),
      exceptionId: reportId,
      ...recovery,
    };
    await tx.fulfillment_events.create({
      data: {
        order_id: stop.delivery.order_id,
        delivery_id: stop.delivery_id,
        id: reportId,
        event_type: 'DISPATCH_EXCEPTION',
        dedupe_key: dedupeKey,
        // M7 R2: the response is kept so a retry with this requestId returns it unchanged.
        payload_json: { ...proof, ...recovery, response },
        created_at: now,
        ...(stop.delivery.status === 'RETURNED_TO_STORE' && {
          processed_at: now,
        }),
      },
    });
    await this.revokeDeliverySessions(tx, [stop.delivery.handover_session_id]);
    return response;
  }

  private async openHandoverRecovery(
    tx: Prisma.TransactionClient,
    stop: DispatchStop,
    input: RecordDeliveryCustody,
    reportId: string,
    now: Date,
  ) {
    const { recoveryId, productionExceptionIds } = await openHandoverRecovery(
      tx,
      {
        orderId: stop.delivery.order_id,
        actorId: input.actorId,
        note: input.note ?? '',
        ringItemIds: input.ringItemIds ?? [],
        reportId,
        now,
        scope: {
          source: 'DISPATCH',
          deliveryId: stop.delivery_id,
          tripId: stop.trip_id,
        },
      },
    );
    return { recoveryId, productionExceptionIds };
  }

  async actAsShipper(input: ActAsShipper) {
    const snapshot = await this.getPublicationContext(input.tripId);
    if (snapshot.trip.shipperId !== input.actorId)
      throw new NotFoundException('Delivery trip not found');
    return this.prisma.$transaction(async (tx) => {
      for (const orderId of [...snapshot.orderIds].sort()) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
      }
      await tx.$queryRaw`SELECT id FROM fulfillment.delivery_trips WHERE id = ${input.tripId}::uuid FOR UPDATE`;
      const trip = await tx.delivery_trips.findUniqueOrThrow({
        where: { id: input.tripId },
        include: TRIP_INCLUDE,
      });
      const dedupeKey = `delivery-trip-action:${trip.id}:${input.requestId}`;
      const existing = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: dedupeKey },
      });
      if (existing) {
        const saved = existing.payload_json;
        if (
          saved === null ||
          typeof saved !== 'object' ||
          Array.isArray(saved) ||
          saved.action !== input.action ||
          saved.reason !== (input.reason ?? null) ||
          (saved.delayMinutes ?? null) !== (input.delayMinutes ?? null) ||
          saved.expectedRevision !== input.expectedRevision ||
          saved.actorId !== input.actorId
        )
          throw new ConflictException(REQUEST_ID_IN_USE);
        // M7 R2: the current trip, stamped with when this request was first applied.
        return {
          ...toSummary(trip),
          appliedAt: (
            existing.processed_at ?? existing.created_at
          ).toISOString(),
        };
      }
      if (
        !trip.stops.length ||
        trip.revision !== input.expectedRevision ||
        !['PUBLISHED', 'IN_PROGRESS'].includes(trip.status)
      )
        throw new ConflictException('Delivery trip status or revision changed');

      const now = new Date();
      let summary = toSummary(trip);
      if (input.action === 'REPORT_DELAY' && trip.status !== 'IN_PROGRESS')
        throw new ConflictException('The trip is not active');
      if (input.action === 'START_TRIP') {
        const today = new Date(now.getTime() + 7 * 60 * 60_000)
          .toISOString()
          .slice(0, 10);
        if (trip.status !== 'PUBLISHED' || summary.date !== today)
          throw new ConflictException(
            'The trip must be published for today before departure',
          );
        for (const stop of trip.stops)
          await requireDispatchUnblocked(tx, stop.delivery_id, trip.id);
        for (const orderId of snapshot.orderIds)
          await requireHandoverUnblocked(tx, orderId);
        const deliveryIds = trip.stops.map(({ delivery_id }) => delivery_id);
        const scans = await tx.fulfillment_events.findMany({
          where: {
            delivery_id: { in: deliveryIds },
            event_type: 'STAFF_RECEIVE',
            payload_json: { path: ['tripId'], equals: trip.id },
          },
          select: { delivery_id: true },
        });
        const scanned = new Set(scans.map(({ delivery_id }) => delivery_id));
        if (!deliveryIds.every((id) => scanned.has(id)))
          throw new ConflictException(
            'The shipper has not received every package in the manifest',
          );
        // Every parcel is scanned: they are picked up together as the trip departs.
        const updatedDeliveries = await tx.deliveries.updateMany({
          where: {
            id: { in: deliveryIds },
            status: 'READY_FOR_PICKUP',
            assigned_delivery_staff_id: input.actorId,
          },
          data: {
            status: 'OUT_FOR_DELIVERY',
            picked_up_at: now,
            out_for_delivery_at: now,
            updated_at: now,
          },
        });
        if (updatedDeliveries.count !== trip.stops.length)
          throw new ConflictException(
            'The shipper has not received every package in the manifest',
          );
        const started = await tx.delivery_trips.update({
          where: { id: trip.id },
          data: {
            status: 'IN_PROGRESS',
            started_at: now,
            updated_at: now,
            revision: { increment: 1 },
          },
          include: TRIP_INCLUDE,
        });
        summary = toSummary(started);
        const packages = await tx.deliveries.findMany({
          where: {
            id: { in: trip.stops.map(({ delivery_id }) => delivery_id) },
          },
          select: { id: true, order_id: true },
        });
        await tx.fulfillment_events.createMany({
          data: packages.map((delivery) => ({
            order_id: delivery.order_id,
            delivery_id: delivery.id,
            event_type: 'DELIVERY_DEPARTED_EMAIL',
            dedupe_key: 'DELIVERY_DEPARTED_EMAIL:' + delivery.id,
            due_at: now,
            payload_json: { tripId: trip.id },
          })),
        });
      }
      if (trip.status === 'IN_PROGRESS' || input.action === 'START_TRIP')
        await this.queueEta(
          tx,
          trip.id,
          snapshot.orderIds[0],
          input.requestId,
          now,
          input.delayMinutes,
        );
      await tx.fulfillment_events.create({
        data: {
          order_id: snapshot.orderIds[0],
          event_type: input.action,
          dedupe_key: dedupeKey,
          processed_at: now,
          payload_json: {
            tripId: trip.id,
            actorId: input.actorId,
            action: input.action,
            reason: input.reason ?? null,
            delayMinutes: input.delayMinutes ?? null,
            expectedRevision: input.expectedRevision,
            revision: summary.revision,
          },
        },
      });
      return { ...summary, appliedAt: now.toISOString() };
    });
  }

  async actAsManager(input: ManagedDeliveryTrip) {
    const snapshot = await this.getPublicationContext(input.tripId);
    if (
      input.action === 'SEND_DELIVERY_WINDOW' &&
      snapshot.trip.status === 'DRAFT'
    ) {
      const draft = await this.prisma.delivery_trips.findUniqueOrThrow({
        where: { id: input.tripId },
        include: TRIP_INCLUDE,
      });
      const stops = await this.readPublicationStops(this.prisma, draft);
      if (!stops.length || !(await this.routes.canFollow(stops)))
        throw new ConflictException('The current manifest is not feasible');
    }
    return this.prisma.$transaction(async (tx) => {
      for (const orderId of [...snapshot.orderIds].sort()) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
      }
      await tx.$queryRaw`SELECT id FROM fulfillment.delivery_trips WHERE id = ${input.tripId}::uuid FOR UPDATE`;
      const trip = await tx.delivery_trips.findUniqueOrThrow({
        where: { id: input.tripId },
        include: TRIP_INCLUDE,
      });
      const dedupeKey = `managed-delivery-trip:${trip.id}:${input.requestId}`;
      const command = {
        action: input.action,
        actorId: input.actorId,
        tripId: trip.id,
        expectedRevision: input.expectedRevision,
        reason: input.reason ?? null,
        incidentId: input.incidentId ?? null,
        deliveryId: input.deliveryId ?? null,
        chooseNewDate: input.chooseNewDate ?? null,
      };
      const previous = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: dedupeKey },
      });
      if (previous) {
        const saved = jsonObject(previous.payload_json);
        if (
          !saved ||
          Object.entries(command).some(([key, value]) => saved[key] !== value)
        )
          throw new ConflictException(
            'The same trip action has different data',
          );
        return toSummary(trip);
      }
      if (
        trip.revision !== input.expectedRevision ||
        trip.revision !== snapshot.trip.revision
      )
        throw new ConflictException('The delivery trip changed');
      if (!snapshot.orderIds[0])
        throw new ConflictException('The manifest is empty');
      const now = new Date();
      if (input.action === 'SEND_DELIVERY_WINDOW') {
        if (trip.status !== 'DRAFT')
          throw new ConflictException(
            'The delivery trip must still be a draft',
          );
        await this.prepareDeliveryWindows(tx, trip, now);
      } else if (input.action === 'RESOLVE_INCIDENT') {
        await this.resolveOperationalIncident(
          tx,
          trip,
          input.incidentId,
          input.expectedScopeToken,
          now,
        );
        if (trip.status === 'IN_PROGRESS')
          await this.queueEta(
            tx,
            trip.id,
            snapshot.orderIds[0],
            'incident:' + input.requestId,
            now,
          );
      } else if (input.action === 'REQUEUE_DELIVERY') {
        await this.requeueReturnedDelivery(tx, trip, input, now);
      } else {
        if (trip.status !== 'IN_PROGRESS')
          throw new ConflictException('The trip is not active');
        await this.queueEta(
          tx,
          trip.id,
          snapshot.orderIds[0],
          input.requestId,
          now,
        );
      }
      const updated =
        input.action === 'SEND_DELIVERY_WINDOW' ||
        input.action === 'REFRESH_ETA'
          ? trip
          : await tx.delivery_trips.update({
              where: { id: trip.id },
              data: { revision: { increment: 1 }, updated_at: now },
              include: TRIP_INCLUDE,
            });
      await tx.fulfillment_events.create({
        data: {
          order_id: snapshot.orderIds[0],
          event_type: input.action,
          dedupe_key: dedupeKey,
          processed_at: now,
          payload_json: command,
        },
      });
      return toSummary(updated);
    });
  }

  private async prepareDeliveryWindows(
    tx: Prisma.TransactionClient,
    trip: TripRow,
    now: Date,
  ) {
    const date = trip.trip_date.toISOString().slice(0, 10);
    const today = vietnamDay(now);
    const tomorrow = vietnamDay(new Date(now.getTime() + 86_400_000));
    if (date !== today && date !== tomorrow)
      throw new ConflictException(
        'The window is sent on D-1 or when replanning today',
      );
    const stops = await this.readPublicationStops(tx, trip);
    // A notice that ended FAILED is re-queued (new send attempt); SENT or
    // still-pending notices are left alone so no duplicate email is sent.
    const existing = await tx.fulfillment_events.findMany({
      where: {
        dedupe_key: {
          in: stops.map((stop) =>
            windowNoticeKey(trip.id, stop.appointmentId, stop.stopId),
          ),
        },
      },
      select: { id: true, payload_json: true, processed_at: true },
    });
    for (const notice of existing) {
      const payload = jsonObject(notice.payload_json);
      if (!notice.processed_at || !payload?.emailFailed || payload.sentAt)
        continue;
      const rest = Object.fromEntries(
        Object.entries(payload).filter(([key]) => key !== 'emailFailed'),
      );
      const attempt =
        typeof payload.noticeAttempt === 'number' ? payload.noticeAttempt : 0;
      await tx.fulfillment_events.updateMany({
        where: { id: notice.id, processed_at: { not: null } },
        data: {
          processed_at: null,
          due_at: now,
          payload_json: { ...rest, noticeAttempt: attempt + 1 },
        },
      });
    }
    await tx.fulfillment_events.createMany({
      data: stops.map((stop) => ({
        order_id: stop.orderId,
        appointment_id: stop.appointmentId,
        event_type: 'DELIVERY_REMINDER_D1',
        dedupe_key: windowNoticeKey(trip.id, stop.appointmentId, stop.stopId),
        due_at: now,
        payload_json: {
          timeWindow: stop.timeWindow,
          tripId: trip.id,
          stopId: stop.stopId,
          deliveryId: stop.deliveryId,
        },
      })),
      skipDuplicates: true,
    });
  }

  private async resolveOperationalIncident(
    tx: Prisma.TransactionClient,
    trip: TripRow,
    incidentId: string | undefined,
    expectedScopeToken: string | undefined,
    now: Date,
  ) {
    if (!incidentId || !['IN_PROGRESS', 'PUBLISHED'].includes(trip.status))
      throw new ConflictException('An active trip incident is required');
    // The preview endpoint selects through the very same function.
    const scope = await loadIncidentScope(tx, trip, incidentId);
    const incident = scope.incident;
    const affected = scope.deliveries;
    if (incident.eventType === 'DISPATCH_EXCEPTION' && incident.processedAt)
      throw new ConflictException(
        'The dispatch exception has already been cleared',
      );
    if (
      expectedScopeToken !== undefined &&
      expectedScopeToken !== scope.scopeToken
    )
      throw new ConflictException(INCIDENT_SCOPE_CHANGED);
    if (!affected.length)
      throw new ConflictException('No outstanding packages match the incident');
    await this.revokeDeliverySessions(
      tx,
      affected.map((record) => record.handoverSessionId),
    );
    await tx.deliveries.updateMany({
      where: { id: { in: affected.map((record) => record.id) } },
      data: {
        status: 'RETURN_TO_STORE',
        handover_session_id: null,
        updated_at: now,
      },
    });
    await tx.fulfillment_events.createMany({
      data: affected.map((record) => ({
        order_id: record.orderId,
        delivery_id: record.id,
        event_type: 'DELIVERY_OPERATIONAL_RETURN',
        dedupe_key: `operational-return:${incident.id}:${record.id}`,
        processed_at: now,
        payload_json: {
          tripId: trip.id,
          incidentId: incident.id,
          previousStatus: record.status,
        },
      })),
      skipDuplicates: true,
    });
  }

  private async requeueReturnedDelivery(
    tx: Prisma.TransactionClient,
    trip: TripRow,
    input: ManagedDeliveryTrip,
    now: Date,
  ) {
    if (trip.status !== 'CLOSED' || !input.deliveryId)
      throw new ConflictException(
        'Reconcile and close the interrupted trip before replanning',
      );
    const stop = trip.stops.find((row) => row.delivery_id === input.deliveryId);
    if (!stop)
      throw new NotFoundException(
        'Delivery is outside the reconciled manifest',
      );
    const delivery = await tx.deliveries.findUniqueOrThrow({
      where: { id: stop.delivery_id },
    });
    const evidence = (
      await loadRequeueEvidence(tx, trip.id, [delivery.id])
    ).get(delivery.id);
    // Same rule the staff trip read shows; the handover block is checked below.
    const eligibility = evaluateRequeueEligibility({
      tripStatus: trip.status,
      tripDate: trip.trip_date.toISOString().slice(0, 10),
      today: vietnamDay(now),
      deliveryStatus: delivery.status,
      operationalReturnAt: evidence?.operationalReturnAt,
      storeReceivedAt: evidence?.storeReceivedAt,
      handoverBlocked: false,
    });
    if (!eligibility.eligible)
      throw new ConflictException(
        'Store custody must be verified for the interrupted delivery',
      );
    await requireHandoverUnblocked(tx, delivery.order_id);
    const chooseNewDate = input.chooseNewDate === true;
    if (!chooseNewDate && eligibility.requiresNewDate)
      throw new ConflictException(
        'The customer must choose a new delivery date',
      );
    await tx.delivery_trip_stops.update({
      where: { id: stop.id },
      data: { removed_at: now },
    });
    await tx.deliveries.update({
      where: { id: delivery.id },
      data: {
        status: 'CREATED',
        assigned_delivery_staff_id: null,
        assigned_by_user_id: null,
        assigned_at: null,
        picked_up_at: null,
        out_for_delivery_at: null,
        handover_session_id: null,
        ...(chooseNewDate && {
          scheduled_date: null,
          delivery_window_start: null,
          delivery_window_end: null,
        }),
        updated_at: now,
      },
    });
    // Q09: the shipper sees the stop leave their closed trip (sent after commit).
    await tx.fulfillment_events.createMany({
      data: {
        order_id: delivery.order_id,
        delivery_id: delivery.id,
        event_type: 'SHIPPER_ASSIGNMENT_REVOKED',
        dedupe_key: `SHIPPER_ASSIGNMENT_REVOKED:${trip.id}:${delivery.id}`,
        due_at: now,
        payload_json: {
          tripId: trip.id,
          shipperUserId: trip.shipper_user_id,
          tripDate: trip.trip_date.toISOString().slice(0, 10),
        },
      },
      skipDuplicates: true,
    });
    if (chooseNewDate) {
      await tx.appointments.updateMany({
        where: {
          order_id: delivery.order_id,
          mode: 'DELIVERY',
          status: 'SCHEDULED',
        },
        data: { status: 'SUPERSEDED' },
      });
      await tx.fulfillment_events.create({
        data: {
          order_id: delivery.order_id,
          delivery_id: delivery.id,
          event_type: 'DELIVERY_REBOOK_EMAIL',
          dedupe_key: `DELIVERY_INCIDENT_REBOOK:${delivery.id}:${input.requestId}`,
          due_at: now,
          payload_json: { operationalRecovery: true },
        },
      });
    }
  }

  private async revokeDeliverySessions(
    tx: Prisma.TransactionClient,
    ids: readonly (string | null)[],
  ) {
    await tx.handover_sessions.updateMany({
      where: {
        id: { in: ids.filter((id): id is string => id !== null) },
        status: { in: ['CREATED', 'VERIFIED'] },
      },
      data: { status: 'CANCELLED' },
    });
  }

  private async queueEta(
    tx: Prisma.TransactionClient,
    tripId: string,
    orderId: string,
    requestId: string,
    now: Date,
    delayMinutes?: number,
  ) {
    await tx.fulfillment_events.createMany({
      data: [
        {
          order_id: orderId,
          event_type: 'DELIVERY_ETA_RECALCULATE',
          dedupe_key: `DELIVERY_ETA_RECALCULATE:${tripId}:${requestId}`,
          due_at: now,
          created_at: now,
          payload_json: { tripId, delayMinutes: delayMinutes ?? null },
        },
      ],
      skipDuplicates: true,
    });
  }

  async publish(input: QualifiedDeliveryTrip) {
    const snapshot = await this.getPublicationContext(input.tripId);
    if (snapshot.trip.status === 'DRAFT') {
      const draft = await this.prisma.delivery_trips.findUniqueOrThrow({
        where: { id: input.tripId },
        include: TRIP_INCLUDE,
      });
      if (
        !(await this.routes.canFollow(
          await this.readPublicationStops(this.prisma, draft),
        ))
      )
        throw new ConflictException(
          'The manifest sequence cannot be served and return to the Store in time',
        );
    }
    return this.prisma.$transaction(
      async (tx) => {
        for (const orderId of [...snapshot.orderIds].sort()) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
        }
        await tx.$queryRaw`SELECT id FROM fulfillment.delivery_trips WHERE id = ${input.tripId}::uuid FOR UPDATE`;
        const trip = await tx.delivery_trips.findUniqueOrThrow({
          where: { id: input.tripId },
          include: TRIP_INCLUDE,
        });
        const dedupeKey = `delivery-trip-published:${trip.id}:${input.requestId}`;
        const previous = await tx.fulfillment_events.findUnique({
          where: { dedupe_key: dedupeKey },
        });
        if (
          previous &&
          trip.status === 'PUBLISHED' &&
          trip.revision === input.expectedRevision + 1
        )
          return toSummary(trip);
        if (
          trip.status !== 'DRAFT' ||
          trip.revision !== input.expectedRevision ||
          trip.revision !== snapshot.trip.revision ||
          !trip.stops.length ||
          trip.stops.length > trip.capacity
        ) {
          throw new ConflictException(
            'The delivery trip changed or cannot be published',
          );
        }
        const now = new Date();
        const date = trip.trip_date.toISOString().slice(0, 10);
        const today = new Date(now.getTime() + 7 * 60 * 60_000)
          .toISOString()
          .slice(0, 10);
        if (date < today)
          throw new ConflictException('The delivery trip date has passed');
        // 04b (decision 10/12/2026): publish only after the D-1 answer deadline, so a customer's
        // NOT_AVAILABLE always finds the trip DRAFT and takes the delivery off it.
        if (isWindowResponseOpen(date, now))
          throw new ConflictException(
            `${TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE}:${windowResponseDeadline(date).toISOString()}`,
          );
        const stops = await this.readPublicationStops(tx, trip);
        const notices = await tx.fulfillment_events.findMany({
          where: {
            dedupe_key: {
              in: stops.map((stop) =>
                windowNoticeKey(trip.id, stop.appointmentId, stop.stopId),
              ),
            },
          },
          select: { dedupe_key: true, payload_json: true },
        });
        const sent = new Set(
          notices
            .filter((notice) => jsonObject(notice.payload_json)?.sentAt)
            .map((notice) => notice.dedupe_key),
        );
        const unsent = stops.filter(
          (stop) =>
            !sent.has(
              windowNoticeKey(trip.id, stop.appointmentId, stop.stopId),
            ),
        );
        if (unsent.length)
          throw new ConflictException(
            'DELIVERY_WINDOW_NOT_SENT:' +
              [...new Set(unsent.map((stop) => stop.orderId))].join(','),
          );
        for (const stop of stops) {
          const verified = input.verifiedOrders?.get(stop.orderId);
          const expiresAt = new Date(date + 'T' + stop.windowEnd + ':00+07:00');
          if (!verified || expiresAt <= now || stop.existingSessionId)
            throw new ConflictException(
              'The delivery QR session cannot be opened for this manifest',
            );
          const sessionId = randomUUID();
          const nonce = randomUUID();
          const token = this.qr.issue({
            ...verified,
            orderId: stop.orderId,
            deliveryId: stop.deliveryId,
            appointmentId: stop.appointmentId,
            sessionId,
            recipientName: stop.recipientName,
            expiresAt,
            nonce,
          });
          await tx.handover_sessions.create({
            data: {
              id: sessionId,
              order_id: stop.orderId,
              appointment_id: stop.appointmentId,
              handover_type: 'SALE_DELIVERY',
              recipient_name: stop.recipientName,
              recipient_phone: stop.recipientPhone,
              qr_nonce: nonce,
              token_hash: this.qr.hash(token),
              expires_at: expiresAt,
            },
          });
          await tx.deliveries.update({
            where: { id: stop.deliveryId },
            data: { handover_session_id: sessionId },
          });
        }
        const updated = await tx.delivery_trips.update({
          where: { id: trip.id },
          data: {
            status: 'PUBLISHED',
            published_at: now,
            updated_at: now,
            revision: { increment: 1 },
          },
          include: TRIP_INCLUDE,
        });
        await tx.fulfillment_events.create({
          data: {
            order_id: snapshot.orderIds[0],
            event_type: 'DELIVERY_TRIP_PUBLISHED',
            dedupe_key: dedupeKey,
            processed_at: now,
            payload_json: {
              tripId: trip.id,
              actorId: input.actorId,
              revision: updated.revision,
            },
          },
        });
        await tx.fulfillment_events.createMany({
          data: [
            {
              order_id: snapshot.orderIds[0],
              event_type: 'SHIPPER_TRIP_PUBLISHED',
              dedupe_key: 'SHIPPER_TRIP_PUBLISHED:' + trip.id,
              due_at: now,
              payload_json: {
                tripId: trip.id,
                shipperUserId: trip.shipper_user_id,
                tripDate: date,
              },
            },
          ],
        });
        return toSummary(updated);
      },
      { timeout: 8000 },
    );
  }

  async close(input: PublishDeliveryTrip) {
    const snapshot = await this.getPublicationContext(input.tripId);
    return this.prisma.$transaction(async (tx) => {
      for (const orderId of [...snapshot.orderIds].sort()) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
      }
      await tx.$queryRaw`SELECT id FROM fulfillment.delivery_trips WHERE id = ${input.tripId}::uuid FOR UPDATE`;
      const trip = await tx.delivery_trips.findUniqueOrThrow({
        where: { id: input.tripId },
        include: TRIP_INCLUDE,
      });
      const dedupeKey = `delivery-trip-closed:${trip.id}:${input.requestId}`;
      const previous = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: dedupeKey },
      });
      if (
        previous &&
        trip.status === 'CLOSED' &&
        trip.revision === input.expectedRevision + 1
      )
        return toSummary(trip);
      if (
        !['IN_PROGRESS', 'PUBLISHED'].includes(trip.status) ||
        trip.revision !== input.expectedRevision ||
        !trip.stops.length
      )
        throw new ConflictException(
          'Delivery trip status or revision does not permit closing',
        );
      const ids = trip.stops.map(({ delivery_id }) => delivery_id);
      const reconciled = await tx.deliveries.count({
        where: {
          id: { in: ids },
          OR: [
            { status: 'DELIVERED', handover_record_id: { not: null } },
            {
              status: 'RETURNED_TO_STORE',
              // D-S7/S8: only the Store receipt of THIS trip counts; a receipt from an earlier
              // trip of the same delivery must not make a new trip closable.
              fulfillment_events: {
                some: {
                  event_type: 'STORE_RETURN_RECEIVE',
                  payload_json: { path: ['tripId'], equals: trip.id },
                },
              },
            },
          ],
        },
      });
      if (reconciled !== ids.length)
        throw new ConflictException(
          'Every package must be delivered or received back by the Store',
        );
      const now = new Date();
      const closed = await tx.delivery_trips.update({
        where: { id: trip.id },
        data: {
          status: 'CLOSED',
          closed_at: now,
          updated_at: now,
          revision: { increment: 1 },
        },
        include: TRIP_INCLUDE,
      });
      await tx.fulfillment_events.create({
        data: {
          order_id: snapshot.orderIds[0],
          event_type: 'DELIVERY_TRIP_CLOSED',
          dedupe_key: dedupeKey,
          processed_at: now,
          payload_json: {
            tripId: trip.id,
            actorId: input.actorId,
            revision: closed.revision,
          },
        },
      });
      return toSummary(closed);
    });
  }

  /**
   * 2026-12-11: same locks and "nothing left the Store" rule as cancel. Only the courier changes:
   * the trip, and the assignment of its packages that are still ASSIGNED. For a PUBLISHED trip the
   * previous courier gets SHIPPER_TRIP_REASSIGNED and the new one SHIPPER_TRIP_PUBLISHED.
   */
  async reassignShipper(
    input: PublishDeliveryTrip & { shipperId: string; reason?: string },
  ) {
    const snapshot = await this.getPublicationContext(input.tripId);
    return this.prisma.$transaction(async (tx) => {
      for (const orderId of [...snapshot.orderIds].sort()) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
      }
      await tx.$queryRaw`SELECT id FROM fulfillment.delivery_trips WHERE id = ${input.tripId}::uuid FOR UPDATE`;
      const trip = await tx.delivery_trips.findUniqueOrThrow({
        where: { id: input.tripId },
        include: TRIP_INCLUDE,
      });
      const dedupeKey = `delivery-trip-reassigned:${trip.id}:${input.requestId}`;
      const previous = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: dedupeKey },
        select: { id: true },
      });
      if (previous) {
        if (trip.shipper_user_id !== input.shipperId)
          throw new ConflictException(
            'Reassignment request no longer matches the trip',
          );
        return toSummary(trip);
      }
      if (
        !['DRAFT', 'PUBLISHED'].includes(trip.status) ||
        trip.revision !== input.expectedRevision ||
        trip.revision !== snapshot.trip.revision
      )
        throw new ConflictException(
          'Delivery trip status or revision does not permit changing its courier',
        );
      if (trip.shipper_user_id === input.shipperId)
        throw new ConflictException('The trip already has this courier');
      const busy = await tx.delivery_trips.findFirst({
        where: {
          shipper_user_id: input.shipperId,
          trip_date: trip.trip_date,
          status: { not: 'CANCELLED' },
          id: { not: trip.id },
        },
        select: { id: true },
      });
      if (busy)
        throw new ConflictException(
          'The new courier already has a trip on this date',
        );
      const deliveries = await tx.deliveries.findMany({
        where: { id: { in: trip.stops.map(({ delivery_id }) => delivery_id) } },
        select: { id: true, order_id: true, status: true },
      });
      if (
        deliveries.some(
          ({ status }) => !['ASSIGNED', 'CANCELLED'].includes(status),
        )
      )
        throw new ConflictException(
          'A package has already left the Store release workflow',
        );
      for (const delivery of deliveries) {
        await requireDispatchUnblocked(tx, delivery.id, trip.id);
        await requireHandoverUnblocked(tx, delivery.order_id);
      }
      const now = new Date();
      const date = trip.trip_date.toISOString().slice(0, 10);
      await tx.deliveries.updateMany({
        where: {
          id: { in: deliveries.map(({ id }) => id) },
          status: 'ASSIGNED',
          assigned_delivery_staff_id: trip.shipper_user_id,
        },
        data: {
          assigned_delivery_staff_id: input.shipperId,
          assigned_by_user_id: input.actorId,
          assigned_at: now,
          updated_at: now,
        },
      });
      const updated = await tx.delivery_trips.update({
        where: { id: trip.id },
        data: {
          shipper_user_id: input.shipperId,
          revision: { increment: 1 },
          updated_at: now,
        },
        include: TRIP_INCLUDE,
      });
      const orderId = deliveries[0]?.order_id ?? snapshot.orderIds[0];
      if (orderId) {
        if (trip.status === 'PUBLISHED') {
          // The previous courier is no longer told about a trip that is not theirs any more.
          await tx.fulfillment_events.updateMany({
            where: {
              processed_at: null,
              dedupe_key: { startsWith: 'SHIPPER_TRIP_PUBLISHED:' + trip.id },
            },
            data: { processed_at: now },
          });
          await tx.fulfillment_events.createMany({
            data: [
              {
                order_id: orderId,
                event_type: 'SHIPPER_TRIP_REASSIGNED',
                dedupe_key: `SHIPPER_TRIP_REASSIGNED:${trip.id}:${trip.shipper_user_id}:${input.requestId}`,
                due_at: now,
                payload_json: {
                  tripId: trip.id,
                  shipperUserId: trip.shipper_user_id,
                  tripDate: date,
                },
              },
              {
                order_id: orderId,
                event_type: 'SHIPPER_TRIP_PUBLISHED',
                dedupe_key: `SHIPPER_TRIP_PUBLISHED:${trip.id}:${input.shipperId}:${input.requestId}`,
                due_at: now,
                payload_json: {
                  tripId: trip.id,
                  shipperUserId: input.shipperId,
                  tripDate: date,
                },
              },
            ],
            skipDuplicates: true,
          });
        }
        await tx.fulfillment_events.create({
          data: {
            order_id: orderId,
            event_type: 'DELIVERY_TRIP_SHIPPER_REASSIGNED',
            dedupe_key: dedupeKey,
            processed_at: now,
            payload_json: {
              tripId: trip.id,
              actorId: input.actorId,
              fromShipperId: trip.shipper_user_id,
              toShipperId: input.shipperId,
              reason: input.reason ?? null,
              revision: updated.revision,
            },
          },
        });
      }
      return toSummary(updated);
    });
  }

  async cancel(input: PublishDeliveryTrip & { reason?: string }) {
    const snapshot = await this.getPublicationContext(input.tripId);
    // Plan A4: the capacity ratio is read before the transaction.
    const { DELIVERY_BOOKABLE_CAPACITY_RATIO: capacityRatio } =
      await this.settings.get();
    return this.prisma.$transaction(async (tx) => {
      for (const orderId of [...snapshot.orderIds].sort()) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'fulfillment:delivery-date:' + snapshot.trip.date}, 0))`;
      await tx.$queryRaw`SELECT id FROM fulfillment.delivery_trips WHERE id = ${input.tripId}::uuid FOR UPDATE`;
      const trip = await tx.delivery_trips.findUniqueOrThrow({
        where: { id: input.tripId },
        include: TRIP_INCLUDE,
      });
      if (
        trip.status === 'CANCELLED' &&
        trip.revision === input.expectedRevision + 1
      )
        return toSummary(trip);
      if (
        !['DRAFT', 'PUBLISHED'].includes(trip.status) ||
        trip.revision !== input.expectedRevision ||
        trip.revision !== snapshot.trip.revision
      )
        throw new ConflictException(
          'Delivery trip status or revision does not permit cancellation',
        );
      const deliveries = await tx.deliveries.findMany({
        where: { id: { in: trip.stops.map(({ delivery_id }) => delivery_id) } },
        select: {
          id: true,
          order_id: true,
          status: true,
          handover_session_id: true,
        },
      });
      if (
        deliveries.some(
          ({ status }) => !['ASSIGNED', 'CANCELLED'].includes(status),
        )
      )
        throw new ConflictException(
          'A package has already left the Store release workflow',
        );
      for (const delivery of deliveries) {
        await requireDispatchUnblocked(tx, delivery.id, trip.id);
        await requireHandoverUnblocked(tx, delivery.order_id);
      }
      if (trip.status === 'DRAFT') {
        const [roster, bookings] = await Promise.all([
          tx.delivery_trips.aggregate({
            where: {
              trip_date: trip.trip_date,
              status: 'DRAFT',
              id: { not: trip.id },
            },
            _sum: { capacity: true },
          }),
          tx.appointments.count({
            where: {
              scheduled_date: trip.trip_date,
              mode: 'DELIVERY',
              status: 'SCHEDULED',
            },
          }),
        ]);
        if (
          bookings > bookableCapacity(roster._sum.capacity ?? 0, capacityRatio)
        )
          throw new ConflictException(
            'Confirmed reservations need a replacement shipper before cancelling the draft',
          );
      }
      const now = new Date();
      const sessions = deliveries.flatMap(({ handover_session_id }) =>
        handover_session_id ? [handover_session_id] : [],
      );
      await tx.handover_sessions.updateMany({
        where: {
          id: { in: sessions },
          status: { in: ['CREATED', 'VERIFIED'] },
        },
        data: { status: 'CANCELLED' },
      });
      await tx.deliveries.updateMany({
        where: { id: { in: deliveries.map(({ id }) => id) } },
        data: { handover_session_id: null },
      });
      await tx.delivery_trip_stops.updateMany({
        where: { trip_id: trip.id, removed_at: null },
        data: { removed_at: now },
      });
      await tx.fulfillment_events.updateMany({
        where: {
          processed_at: null,
          OR: [
            { dedupe_key: { startsWith: `DELIVERY_REMINDER_D1:${trip.id}:` } },
            // Also the announcement to a courier the trip was reassigned to.
            { dedupe_key: { startsWith: 'SHIPPER_TRIP_PUBLISHED:' + trip.id } },
          ],
        },
        data: { processed_at: now },
      });
      const cancelled = await tx.delivery_trips.update({
        where: { id: trip.id },
        data: {
          status: 'CANCELLED',
          cancelled_at: now,
          updated_at: now,
          revision: { increment: 1 },
        },
        include: TRIP_INCLUDE,
      });
      // Q09: a shipper only knows a published trip (Q05); its stops go back to planning.
      if (trip.status === 'PUBLISHED' && deliveries[0])
        await tx.fulfillment_events.createMany({
          data: {
            order_id: deliveries[0].order_id,
            event_type: 'SHIPPER_DELIVERY_RESCHEDULED',
            dedupe_key: 'SHIPPER_DELIVERY_RESCHEDULED:' + trip.id,
            due_at: now,
            payload_json: {
              tripId: trip.id,
              shipperUserId: trip.shipper_user_id,
              tripDate: trip.trip_date.toISOString().slice(0, 10),
            },
          },
          skipDuplicates: true,
        });
      if (deliveries[0])
        await tx.fulfillment_events.create({
          data: {
            order_id: deliveries[0].order_id,
            event_type: 'DELIVERY_TRIP_CANCELLED',
            dedupe_key: `delivery-trip-cancelled:${trip.id}:${input.requestId}`,
            processed_at: now,
            payload_json: {
              tripId: trip.id,
              actorId: input.actorId,
              reason: input.reason ?? null,
              revision: cancelled.revision,
            },
          },
        });
      return toSummary(cancelled);
    });
  }

  private readPublicationStops(tx: Prisma.TransactionClient, trip: TripRow) {
    return Promise.all(
      trip.stops.map(async (stop) => {
        const delivery = await tx.deliveries.findFirst({
          where: {
            id: stop.delivery_id,
            claim_id: null,
            status: 'ASSIGNED',
            assigned_delivery_staff_id: trip.shipper_user_id,
            scheduled_date: trip.trip_date,
          },
          select: {
            order_id: true,
            id: true,
            handover_session_id: true,
            recipient_name: true,
            recipient_phone: true,
            delivery_window_start: true,
            delivery_window_end: true,
          },
        });
        if (!delivery)
          throw new ConflictException(
            'The manifest has a delivery that no longer belongs to this trip',
          );
        const [appointment, cancellation] = await Promise.all([
          tx.appointments.findFirst({
            where: {
              order_id: delivery.order_id,
              mode: 'DELIVERY',
              status: 'SCHEDULED',
              scheduled_date: trip.trip_date,
            },
            select: { id: true, delivery_snapshot_json: true },
          }),
          tx.fulfillment_events.findFirst({
            where: {
              order_id: delivery.order_id,
              event_type: 'ORDER_CANCELLATION_STARTED',
            },
            select: { id: true },
          }),
        ]);
        await requireHandoverUnblocked(tx, delivery.order_id);
        await requireDispatchUnblocked(tx, delivery.id, trip.id);
        const point = readDeliveryPoint(appointment?.delivery_snapshot_json);
        const finance =
          appointment &&
          (await tx.fulfillment_events.findUnique({
            where: { dedupe_key: 'DELIVERY_PAYMENT_CUTOFF:' + appointment.id },
            select: { processed_at: true, payload_json: true },
          }));
        const payload = finance?.payload_json;
        if (
          !point ||
          !appointment ||
          cancellation ||
          !finance?.processed_at ||
          !payload ||
          typeof payload !== 'object' ||
          Array.isArray(payload) ||
          payload.outcome !== 'PAID_IN_TIME'
        )
          throw new ConflictException(
            'The manifest has a delivery awaiting a valid appointment or PayOS confirmation',
          );
        const start =
          delivery.delivery_window_start?.toISOString().slice(11, 16) ??
          '09:00';
        const end =
          delivery.delivery_window_end?.toISOString().slice(11, 16) ?? '18:00';
        return {
          point,
          stopId: stop.id,
          deliveryId: delivery.id,
          orderId: delivery.order_id,
          appointmentId: appointment.id,
          timeWindow: start + '–' + end,
          windowStart: start,
          windowEnd: end,
          recipientName: delivery.recipient_name,
          recipientPhone: delivery.recipient_phone,
          existingSessionId: delivery.handover_session_id,
        };
      }),
    );
  }

  async setDraft(input: DraftDeliveryTrip) {
    const dateKey = input.date.toISOString().slice(0, 10);
    // Plan A4: the capacity ratio is read before the transaction.
    const { DELIVERY_BOOKABLE_CAPACITY_RATIO: capacityRatio } =
      await this.settings.get();
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${'fulfillment:delivery-date:' + dateKey}, 0))
      `;
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(
          hashtextextended(${`fulfillment:delivery-trip:${input.shipperId}:${dateKey}`}, 0)
        )
      `;
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM fulfillment.delivery_trips
        WHERE shipper_user_id = ${input.shipperId}::uuid AND trip_date = ${dateKey}::date
          AND status <> 'CANCELLED'
        FOR UPDATE
      `;
      const trip =
        locked &&
        (await tx.delivery_trips.findUniqueOrThrow({
          where: { id: locked.id },
          include: TRIP_INCLUDE,
        }));
      if (!trip) {
        if (input.expectedRevision !== undefined) {
          throw new ConflictException('Delivery trip changed');
        }
        const { count } = await tx.delivery_trips.createMany({
          data: {
            id: input.requestId,
            trip_date: input.date,
            shipper_user_id: input.shipperId,
            capacity: input.capacity,
            created_by_user_id: input.actorId,
          },
          skipDuplicates: true,
        });
        if (count !== 1) {
          throw new ConflictException(
            'Request id or active delivery trip already exists',
          );
        }
        const created = await tx.delivery_trips.findUniqueOrThrow({
          where: { id: input.requestId },
          include: TRIP_INCLUDE,
        });
        return toSummary(created);
      }

      if (trip.status !== 'DRAFT' || input.capacity < trip.stops.length) {
        throw new ConflictException('Delivery trip cannot change capacity');
      }
      if (
        input.capacity === trip.capacity &&
        ((input.expectedRevision === undefined &&
          trip.id === input.requestId &&
          trip.revision === 1) ||
          input.expectedRevision === trip.revision ||
          input.expectedRevision === trip.revision - 1)
      ) {
        return toSummary(trip);
      }
      if (input.expectedRevision !== trip.revision) {
        throw new ConflictException('Delivery trip changed');
      }
      if (input.capacity < trip.capacity) {
        const [roster, bookings] = await Promise.all([
          tx.delivery_trips.aggregate({
            where: { trip_date: input.date, status: 'DRAFT' },
            _sum: { capacity: true },
          }),
          tx.appointments.count({
            where: {
              scheduled_date: input.date,
              mode: 'DELIVERY',
              status: 'SCHEDULED',
            },
          }),
        ]);
        const remainingCapacity =
          (roster._sum.capacity ?? 0) - trip.capacity + input.capacity;
        if (bookings > bookableCapacity(remainingCapacity, capacityRatio))
          throw new ConflictException(
            'Capacity cannot be lower than the confirmed bookings',
          );
      }
      const updated = await tx.delivery_trips.update({
        where: { id: trip.id },
        data: {
          capacity: input.capacity,
          revision: { increment: 1 },
          updated_at: new Date(),
        },
        include: TRIP_INCLUDE,
      });
      return toSummary(updated);
    });
  }

  async setManifest(input: SetDraftTripManifest) {
    return this.prisma.$transaction(async (tx) => {
      // Manual stops may also take a package from the planning pool (2026-12-11), so the same
      // per-order locks as automatic planning are taken whenever the manifest names deliveries.
      if (input.stops.length) {
        const candidates = await tx.deliveries.findMany({
          where: {
            id: { in: input.stops.map(({ deliveryId }) => deliveryId) },
          },
          select: { order_id: true },
          orderBy: { order_id: 'asc' },
        });
        for (const { order_id: orderId } of candidates)
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
      }
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM fulfillment.delivery_trips WHERE id = ${input.tripId}::uuid FOR UPDATE
      `;
      if (!locked) throw new NotFoundException('Delivery trip not found');
      const trip = await tx.delivery_trips.findUniqueOrThrow({
        where: { id: locked.id },
        include: TRIP_INCLUDE,
      });
      if (trip.status !== 'DRAFT' || input.stops.length > trip.capacity) {
        throw new ConflictException(
          'Trip status or capacity does not permit changing its manifest',
        );
      }
      const dedupeKey = `delivery-trip-manifest:${trip.id}:${input.requestId}`;
      const previous = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: dedupeKey },
        select: { payload_json: true },
      });
      if (previous) {
        const same =
          previous.payload_json !== null &&
          typeof previous.payload_json === 'object' &&
          'revision' in previous.payload_json &&
          previous.payload_json.revision === trip.revision &&
          input.stops.length === trip.stops.length &&
          input.stops.every(
            (stop, index) =>
              stop.deliveryId === trip.stops[index]?.delivery_id &&
              stop.packageCode === trip.stops[index]?.package_code &&
              stop.sealCode === trip.stops[index]?.seal_code,
          );
        if (!same)
          throw new ConflictException(
            'Manifest request no longer matches the trip',
          );
        return toSummary(trip);
      }
      if (trip.revision !== input.expectedRevision) {
        throw new ConflictException('Delivery manifest changed');
      }
      const currentIds = trip.stops.map((stop) => stop.delivery_id);
      const nextIds = input.stops.map(({ deliveryId }) => deliveryId);
      if (input.automatic) {
        if (trip.stops.length || !input.stops.length)
          throw new ConflictException(
            'Automatic planning requires an empty draft with eligible packages',
          );
      }
      // Automatic planning assigns every package it chose; a manual manifest assigns the packages
      // it adds from the planning pool (CREATED, same eligibility). Packages already assigned to
      // this courier for the date stay as they are.
      const toAssign = input.automatic
        ? nextIds
        : nextIds.filter((id) => !currentIds.includes(id));
      if (toAssign.length) {
        const ids = toAssign;
        const assigned = await tx.$executeRaw`
          UPDATE fulfillment.deliveries d
          SET status = 'ASSIGNED', assigned_delivery_staff_id = ${trip.shipper_user_id}::uuid,
            assigned_by_user_id = ${input.actorId}::uuid, assigned_at = now(), updated_at = now()
          WHERE d.id = ANY(${ids}::uuid[]) AND d.claim_id IS NULL AND d.status = 'CREATED'
            AND d.scheduled_date = ${trip.trip_date.toISOString().slice(0, 10)}::date
            AND EXISTS (
              SELECT 1 FROM fulfillment.appointments slot
              JOIN fulfillment.fulfillment_events gate ON gate.appointment_id = slot.id
                AND gate.event_type = 'DELIVERY_PAYMENT_CUTOFF' AND gate.processed_at IS NOT NULL
                AND gate.payload_json->>'outcome' = 'PAID_IN_TIME'
              WHERE slot.order_id = d.order_id AND slot.scheduled_date = d.scheduled_date
                AND slot.mode = 'DELIVERY' AND slot.status = 'SCHEDULED'
            )
        `;
        if (input.automatic && assigned !== ids.length)
          throw new ConflictException(
            'A delivery or payment changed while planning the route',
          );
      }
      if (!trip.stops.length && !input.stops.length) return toSummary(trip);
      const deliveries = await tx.deliveries.findMany({
        where: {
          id: { in: input.stops.map((stop) => stop.deliveryId) },
          claim_id: null,
          status: 'ASSIGNED',
          scheduled_date: trip.trip_date,
          assigned_delivery_staff_id: trip.shipper_user_id,
        },
        select: {
          id: true,
          order_id: true,
          delivery_window_start: true,
          delivery_window_end: true,
        },
      });
      if (
        deliveries.length !== input.stops.length ||
        new Set(deliveries.map((delivery) => delivery.order_id)).size !==
          deliveries.length
      ) {
        throw new ConflictException(
          'Manifest must match assigned sales deliveries for this shipper and date',
        );
      }
      const firstOrder =
        deliveries[0] ??
        (await tx.deliveries.findUniqueOrThrow({
          where: { id: trip.stops[0].delivery_id },
          select: { order_id: true },
        }));
      const now = new Date();
      await tx.delivery_trip_stops.updateMany({
        where: { trip_id: trip.id, removed_at: null },
        data: { removed_at: now },
      });
      // A package taken off a draft goes back to the planning pool (not yet accepted by the
      // courier, still assigned to this trip's courier for this date).
      const released = currentIds.filter((id) => !nextIds.includes(id));
      if (released.length)
        await tx.deliveries.updateMany({
          where: {
            id: { in: released },
            claim_id: null,
            status: 'ASSIGNED',
            accepted_at: null,
            scheduled_date: trip.trip_date,
            assigned_delivery_staff_id: trip.shipper_user_id,
          },
          data: {
            status: 'CREATED',
            assigned_delivery_staff_id: null,
            assigned_by_user_id: null,
            assigned_at: null,
            updated_at: now,
          },
        });
      if (input.stops.length) {
        const date = trip.trip_date.toISOString().slice(0, 10);
        const byId = new Map(
          deliveries.map((delivery) => [delivery.id, delivery]),
        );
        const deliveryTime = (
          time: Date | null | undefined,
          fallback: string,
        ) =>
          new Date(
            date +
              'T' +
              (time?.toISOString().slice(11, 19) ?? fallback) +
              '+07:00',
          );
        const { count } = await tx.delivery_trip_stops.createMany({
          data: input.stops.map((stop, index) => ({
            trip_id: trip.id,
            delivery_id: stop.deliveryId,
            stop_sequence: index + 1,
            package_code: stop.packageCode,
            seal_code: stop.sealCode,
            window_start: deliveryTime(
              byId.get(stop.deliveryId)?.delivery_window_start,
              '09:00:00',
            ),
            window_end: deliveryTime(
              byId.get(stop.deliveryId)?.delivery_window_end,
              '18:00:00',
            ),
          })),
          skipDuplicates: true,
        });
        if (count !== input.stops.length) {
          throw new ConflictException(
            'A manifest delivery belongs to another active trip',
          );
        }
      }
      const updated = await tx.delivery_trips.update({
        where: { id: trip.id },
        data: { revision: { increment: 1 }, updated_at: now },
        include: TRIP_INCLUDE,
      });
      await tx.fulfillment_events.create({
        data: {
          order_id: firstOrder.order_id,
          event_type: 'DELIVERY_TRIP_MANIFEST_SET',
          dedupe_key: dedupeKey,
          payload_json: {
            tripId: trip.id,
            actorId: input.actorId,
            revision: updated.revision,
            deliveryIds: input.stops.map((stop) => stop.deliveryId),
          },
        },
      });
      return toSummary(updated);
    });
  }
}

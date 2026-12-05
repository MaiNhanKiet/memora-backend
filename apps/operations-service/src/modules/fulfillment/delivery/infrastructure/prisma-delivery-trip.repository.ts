import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DeliveryTripSummary } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  DELIVERY_FEASIBILITY,
  readDeliveryPoint,
  type DeliveryFeasibility,
} from '../../appointments/application/delivery-feasibility.port';
import { DeliveryQrSigner } from '../application/delivery-qr-signer';
import type {
  ActAsShipper,
  DeliveryTripRepository,
  DraftDeliveryTrip,
  PublishDeliveryTrip,
  QualifiedDeliveryTrip,
  RecordDeliveryCustody,
  SetDraftTripManifest,
} from '../application/delivery-trip.repository';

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
  STAFF_RECEIVE: {
    from: ['READY_FOR_PICKUP'],
    to: 'PICKED_UP',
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

function toSummary(trip: TripRow): DeliveryTripSummary {
  return {
    tripId: trip.id,
    date: trip.trip_date.toISOString().slice(0, 10),
    shipperId: trip.shipper_user_id,
    capacity: trip.capacity,
    status: trip.status,
    revision: trip.revision,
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

@Injectable()
export class PrismaDeliveryTripRepository implements DeliveryTripRepository {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(DELIVERY_FEASIBILITY) private readonly routes: DeliveryFeasibility,
    private readonly qr: DeliveryQrSigner,
  ) {}

  async list(from: Date, to: Date, shipperId?: string) {
    const trips = await this.prisma.delivery_trips.findMany({
      where: {
        trip_date: { gte: from, lte: to },
        ...(shipperId
          ? { shipper_user_id: shipperId, status: { not: 'CANCELLED' } }
          : {}),
      },
      orderBy: [{ trip_date: 'asc' }, { id: 'asc' }],
      include: TRIP_INCLUDE,
    });
    return trips.map(toSummary);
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
    return appointments.flatMap((appointment) => {
      const point = readDeliveryPoint(appointment.delivery_snapshot_json);
      return point ? [{ orderId: appointment.order_id, point }] : [];
    });
  }

  async recordCustody(input: RecordDeliveryCustody) {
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
      const transition = CUSTODY_TRANSITIONS[input.action];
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
      if (existing) {
        const saved = existing.payload_json;
        if (
          saved === null ||
          typeof saved !== 'object' ||
          Array.isArray(saved) ||
          Object.entries(proof).some(([key, value]) => saved[key] !== value)
        )
          throw new ConflictException(
            'The same custody request has different data',
          );
        return {
          deliveryId: input.deliveryId,
          status: transition.to,
          recordedAt: existing.created_at.toISOString(),
        };
      }
      if (
        stop.trip.revision !== input.expectedRevision ||
        stop.trip.status !== transition.trip ||
        !transition.from.includes(stop.delivery.status) ||
        input.packageCode !== stop.package_code ||
        input.sealCode !== stop.seal_code ||
        (input.action !== 'STORE_RETURN_RECEIVE' &&
          input.condition !== 'INTACT')
      ) {
        throw new ConflictException(
          'Custody action does not match the current trip, package or seal',
        );
      }
      const now = new Date();
      await tx.deliveries.update({
        where: { id: stop.delivery_id },
        data: {
          status: transition.to,
          updated_at: now,
          ...(input.action === 'STAFF_RECEIVE' && { picked_up_at: now }),
        },
      });
      await tx.fulfillment_events.create({
        data: {
          order_id: reference.order_id,
          delivery_id: stop.delivery_id,
          event_type: input.action,
          dedupe_key: dedupeKey,
          payload_json: proof,
          created_at: now,
          processed_at: now,
        },
      });
      if (
        input.action === 'STORE_RETURN_RECEIVE' &&
        stop.delivery.attempt_no === 2
      ) {
        const failure = await tx.fulfillment_events.findFirst({
          where: {
            delivery_id: stop.delivery_id,
            event_type: 'DELIVERY_FAILED_ATTEMPT',
          },
          select: { id: true },
        });
        if (failure) {
          await tx.appointments.updateMany({
            where: {
              order_id: reference.order_id,
              mode: 'DELIVERY',
              status: 'SCHEDULED',
            },
            data: { status: 'CANCELLED' },
          });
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
      return {
        deliveryId: input.deliveryId,
        status: transition.to,
        recordedAt: now.toISOString(),
      };
    });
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
          saved.expectedRevision !== input.expectedRevision ||
          saved.actorId !== input.actorId
        )
          throw new ConflictException(
            'The same trip action has different data',
          );
        return toSummary(trip);
      }
      if (
        !trip.stops.length ||
        trip.revision !== input.expectedRevision ||
        !['PUBLISHED', 'IN_PROGRESS'].includes(trip.status)
      )
        throw new ConflictException('Delivery trip status or revision changed');

      const now = new Date();
      let summary = toSummary(trip);
      if (input.action === 'START_TRIP') {
        const today = new Date(now.getTime() + 7 * 60 * 60_000)
          .toISOString()
          .slice(0, 10);
        if (trip.status !== 'PUBLISHED' || summary.date !== today)
          throw new ConflictException(
            'The trip must be published for today before departure',
          );
        const updatedDeliveries = await tx.deliveries.updateMany({
          where: {
            id: { in: trip.stops.map(({ delivery_id }) => delivery_id) },
            status: 'PICKED_UP',
            assigned_delivery_staff_id: input.actorId,
          },
          data: {
            status: 'OUT_FOR_DELIVERY',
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
            expectedRevision: input.expectedRevision,
            revision: summary.revision,
          },
        },
      });
      return summary;
    });
  }

  async publish(input: QualifiedDeliveryTrip) {
    const snapshot = await this.getPublicationContext(input.tripId);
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
        const stops = await this.readPublicationStops(tx, trip);
        if (!(await this.routes.canFollow(stops)))
          throw new ConflictException(
            'The manifest sequence cannot be served and return to the Store in time',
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
            ...stops.map((stop) => ({
              order_id: stop.orderId,
              appointment_id: stop.appointmentId,
              event_type: 'DELIVERY_REMINDER_D1',
              dedupe_key: `DELIVERY_REMINDER_D1:${trip.id}:${stop.appointmentId}`,
              due_at: now,
              payload_json: { timeWindow: stop.timeWindow, tripId: trip.id },
            })),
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
        trip.status !== 'IN_PROGRESS' ||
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
              fulfillment_events: {
                some: { event_type: 'STORE_RETURN_RECEIVE' },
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

  async cancel(input: PublishDeliveryTrip & { reason?: string }) {
    const snapshot = await this.getPublicationContext(input.tripId);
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
        if (bookings > Math.floor((roster._sum.capacity ?? 0) * 0.85))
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
            { dedupe_key: 'SHIPPER_TRIP_PUBLISHED:' + trip.id },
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
        if (bookings > Math.floor(remainingCapacity * 0.85))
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
      if (input.automatic) {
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
      if (input.automatic) {
        if (trip.stops.length || !input.stops.length)
          throw new ConflictException(
            'Automatic planning requires an empty draft with eligible packages',
          );
        const ids = input.stops.map(({ deliveryId }) => deliveryId);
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
        if (assigned !== ids.length)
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
        select: { order_id: true },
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
      if (input.stops.length) {
        const { count } = await tx.delivery_trip_stops.createMany({
          data: input.stops.map((stop, index) => ({
            trip_id: trip.id,
            delivery_id: stop.deliveryId,
            stop_sequence: index + 1,
            package_code: stop.packageCode,
            seal_code: stop.sealCode,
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

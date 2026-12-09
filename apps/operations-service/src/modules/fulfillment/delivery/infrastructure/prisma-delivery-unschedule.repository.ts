import { ConflictException, Injectable } from '@nestjs/common';
import {
  APPOINTMENT_CANCELLED_BY_STORE,
  DELIVERY_UNSCHEDULE_ERRORS,
  type UnscheduleDeliveryResponse,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { BookingClockRecorder } from '../../shared/booking-clock/infrastructure/booking-clock.recorder';
import type {
  DeliveryUnscheduleRepository,
  UnscheduleDeliveryCommand,
} from '../application/delivery-unschedule.repository';

/** Audit event of a Store unschedule; its dedupe key is the idempotency key. */
export const DELIVERY_UNSCHEDULED_BY_STORE = 'DELIVERY_UNSCHEDULED_BY_STORE';

/** Statuses of a parcel that already left the Store release workflow. */
const RELEASED_DELIVERY_STATUSES = [
  'READY_FOR_PICKUP',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
];
/** Statuses of an open sale delivery attempt (waiting for its trip, or already released). */
const OPEN_DELIVERY_STATUSES = [
  'CREATED',
  'ASSIGNED',
  ...RELEASED_DELIVERY_STATUSES,
];

function unscheduleKey(requestId: string) {
  return 'delivery-unschedule:' + requestId;
}

function readReplay(
  saved: Prisma.JsonValue,
  command: UnscheduleDeliveryCommand,
  unscheduledAt: Date,
): UnscheduleDeliveryResponse {
  const payload =
    saved && typeof saved === 'object' && !Array.isArray(saved)
      ? saved
      : undefined;
  if (
    !payload ||
    payload.orderId !== command.orderId ||
    payload.reason !== command.reason ||
    payload.actorId !== command.actorId ||
    typeof payload.appointmentId !== 'string' ||
    typeof payload.scheduledDate !== 'string'
  )
    throw new ConflictException(DELIVERY_UNSCHEDULE_ERRORS.REQUEST_CONFLICT);
  return {
    ...(typeof payload.deliveryId === 'string' && {
      deliveryId: payload.deliveryId,
    }),
    orderId: command.orderId,
    appointmentId: payload.appointmentId,
    appointmentStatus: APPOINTMENT_CANCELLED_BY_STORE,
    scheduledDate: payload.scheduledDate,
    ...(typeof payload.tripId === 'string' && { tripId: payload.tripId }),
    unscheduledAt: unscheduledAt.toISOString(),
  };
}

@Injectable()
export class PrismaDeliveryUnscheduleRepository implements DeliveryUnscheduleRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: BookingClockRecorder,
  ) {}

  unschedule(
    command: UnscheduleDeliveryCommand,
  ): Promise<UnscheduleDeliveryResponse> {
    const { orderId } = command;
    return this.prisma.$transaction(
      async (tx) => {
        // Same lock order as booking and trip changes: the order first, then the trip row.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
        const dedupeKey = unscheduleKey(command.requestId);
        const previous = await tx.fulfillment_events.findUnique({
          where: { dedupe_key: dedupeKey },
          select: { payload_json: true, created_at: true },
        });
        if (previous)
          return readReplay(
            previous.payload_json,
            command,
            previous.created_at,
          );

        const [appointment, cancellation, delivery] = await Promise.all([
          tx.appointments.findFirst({
            where: { order_id: orderId, mode: 'DELIVERY', status: 'SCHEDULED' },
            select: { id: true, scheduled_date: true },
          }),
          tx.fulfillment_events.findFirst({
            where: {
              order_id: orderId,
              event_type: 'ORDER_CANCELLATION_STARTED',
            },
            select: { id: true },
          }),
          // The order's open attempt, if any: none yet while the booking waits for payment or for
          // the Store to create the delivery.
          tx.deliveries.findFirst({
            where: {
              order_id: orderId,
              claim_id: null,
              status: { in: OPEN_DELIVERY_STATUSES },
            },
            orderBy: { attempt_no: 'desc' },
            select: { id: true, status: true, handover_session_id: true },
          }),
        ]);
        if (!appointment || cancellation)
          throw new ConflictException(DELIVERY_UNSCHEDULE_ERRORS.NOT_SCHEDULED);
        if (delivery && RELEASED_DELIVERY_STATUSES.includes(delivery.status))
          throw new ConflictException(DELIVERY_UNSCHEDULE_ERRORS.TRIP_RELEASED);

        const now = new Date();
        const stop =
          delivery &&
          (await tx.delivery_trip_stops.findFirst({
            where: { delivery_id: delivery.id, removed_at: null },
            select: { id: true, trip_id: true },
          }));
        if (stop) {
          const [trip] = await tx.$queryRaw<{ status: string }[]>`
            SELECT status FROM fulfillment.delivery_trips WHERE id = ${stop.trip_id}::uuid FOR UPDATE
          `;
          // A cancelled trip already removed its stops; anything but DRAFT is released.
          if (trip?.status !== 'DRAFT')
            throw new ConflictException(
              DELIVERY_UNSCHEDULE_ERRORS.TRIP_RELEASED,
            );
          await tx.delivery_trip_stops.update({
            where: { id: stop.id },
            data: { removed_at: now },
          });
          // The manifest changed: a stale draft edit or publish must reload it.
          await tx.delivery_trips.update({
            where: { id: stop.trip_id },
            data: { revision: { increment: 1 }, updated_at: now },
          });
          await tx.fulfillment_events.updateMany({
            where: {
              processed_at: null,
              dedupe_key: {
                startsWith: `DELIVERY_REMINDER_D1:${stop.trip_id}:${appointment.id}:`,
              },
            },
            data: { processed_at: now },
          });
        }

        await tx.appointments.update({
          where: { id: appointment.id },
          data: { status: APPOINTMENT_CANCELLED_BY_STORE },
        });
        // Revoke the handover QR of the booking and of the delivery.
        await tx.handover_sessions.updateMany({
          where: {
            OR: [
              { appointment_id: appointment.id },
              ...(delivery?.handover_session_id
                ? [{ id: delivery.handover_session_id }]
                : []),
            ],
            status: { in: ['CREATED', 'VERIFIED'] },
          },
          data: { status: 'CANCELLED' },
        });
        // Same attempt, back to waiting for a date: no new attempt, nothing counted.
        if (delivery)
          await tx.deliveries.update({
            where: { id: delivery.id },
            data: {
              status: 'CREATED',
              assigned_delivery_staff_id: null,
              assigned_by_user_id: null,
              assigned_at: null,
              handover_session_id: null,
              scheduled_date: null,
              delivery_window_start: null,
              delivery_window_end: null,
              updated_at: now,
            },
          });
        const scheduledDate = appointment.scheduled_date
          .toISOString()
          .slice(0, 10);
        const invitation = {
          notice: 'STORE_UNSCHEDULED',
          deliveryDate: scheduledDate,
        };
        await tx.fulfillment_events.createMany({
          data: [
            {
              order_id: orderId,
              appointment_id: appointment.id,
              event_type: DELIVERY_UNSCHEDULED_BY_STORE,
              dedupe_key: dedupeKey,
              created_at: now,
              processed_at: now,
              payload_json: {
                requestId: command.requestId,
                orderId,
                appointmentId: appointment.id,
                scheduledDate,
                deliveryId: delivery?.id ?? null,
                tripId: stop?.trip_id ?? null,
                previousDeliveryStatus: delivery?.status ?? null,
                reason: command.reason,
                actorId: command.actorId,
              },
            },
            // The invitation to choose a new date for free. With an open attempt the operational
            // rebook marker also lets the customer book that attempt again (no redelivery fee);
            // without one the customer books as for a first booking.
            delivery
              ? {
                  order_id: orderId,
                  delivery_id: delivery.id,
                  event_type: 'DELIVERY_REBOOK_EMAIL',
                  dedupe_key: `DELIVERY_INCIDENT_REBOOK:${delivery.id}:${command.requestId}`,
                  created_at: now,
                  due_at: now,
                  payload_json: invitation,
                }
              : {
                  order_id: orderId,
                  appointment_id: appointment.id,
                  event_type: 'DELIVERY_REBOOK_EMAIL',
                  dedupe_key: `DELIVERY_STORE_UNSCHEDULED:${orderId}:${command.requestId}`,
                  created_at: now,
                  due_at: now,
                  payload_json: invitation,
                },
          ],
        });
        // B11: the clock stays paused until the customer books again.
        await this.clock.record(
          tx,
          orderId,
          { type: 'PAUSE', reason: 'STORE_UNSCHEDULED' },
          now,
        );
        return {
          ...(delivery && { deliveryId: delivery.id }),
          orderId,
          appointmentId: appointment.id,
          appointmentStatus: APPOINTMENT_CANCELLED_BY_STORE,
          scheduledDate,
          ...(stop && { tripId: stop.trip_id }),
          unscheduledAt: now.toISOString(),
        };
      },
      { timeout: 8000 },
    );
  }
}

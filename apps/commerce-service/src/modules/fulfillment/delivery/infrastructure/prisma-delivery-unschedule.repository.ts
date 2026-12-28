import { ConflictException, Injectable } from '@nestjs/common';
import {
  APPOINTMENT_CANCELLED_BY_STORE,
  DELIVERY_UNSCHEDULE_ERRORS,
  type UnscheduleDeliveryResponse,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { BookingClockRecorder } from '../../shared/booking-clock/infrastructure/booking-clock.recorder';
import {
  findOpenDeliveryAttempt,
  removeDeliveryBooking,
} from '../../shared/delivery-booking/infrastructure/remove-delivery-booking';
import type {
  DeliveryUnscheduleRepository,
  UnscheduleDeliveryCommand,
} from '../application/delivery-unschedule.repository';

/** Audit event of a Store unschedule; its dedupe key is the idempotency key. */
export const DELIVERY_UNSCHEDULED_BY_STORE = 'DELIVERY_UNSCHEDULED_BY_STORE';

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
    // A request saved before the guard existed has no expectedAppointmentId (same as none).
    (payload.expectedAppointmentId ?? null) !==
      (command.expectedAppointmentId ?? null) ||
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
    private readonly prisma: LegacyPrismaService,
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
          findOpenDeliveryAttempt(tx, orderId),
        ]);
        if (!appointment || cancellation)
          throw new ConflictException(DELIVERY_UNSCHEDULE_ERRORS.NOT_SCHEDULED);
        // 05: the Manager acted on another booking (the customer rebooked meanwhile).
        if (
          command.expectedAppointmentId !== undefined &&
          command.expectedAppointmentId !== appointment.id
        )
          throw new ConflictException(`APPOINTMENT_CHANGED:${appointment.id}`);

        const now = new Date();
        const removal = await removeDeliveryBooking(tx, {
          appointmentId: appointment.id,
          delivery,
          appointmentStatus: APPOINTMENT_CANCELLED_BY_STORE,
          now,
        });
        if (!removal.removed)
          throw new ConflictException(DELIVERY_UNSCHEDULE_ERRORS.TRIP_RELEASED);
        const tripId = removal.tripId;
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
                expectedAppointmentId: command.expectedAppointmentId ?? null,
                scheduledDate,
                deliveryId: delivery?.id ?? null,
                tripId: tripId ?? null,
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
          ...(tripId && { tripId }),
          unscheduledAt: now.toISOString(),
        };
      },
      { timeout: 8000 },
    );
  }
}

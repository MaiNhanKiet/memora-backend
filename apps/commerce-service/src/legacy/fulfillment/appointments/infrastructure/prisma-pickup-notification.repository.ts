import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  PICKUP_EMAIL_TYPES,
  type PickupEmailEvent,
  type DeliveryEtaStop,
  type PickupNotificationRepository,
} from '../application/pickup-notification.repository';

import { readDeliveryPoint } from '../application/delivery-feasibility.port';
import { BookingClockRecorder } from '../../shared/booking-clock/infrastructure/booking-clock.recorder';

@Injectable()
export class PrismaPickupNotificationRepository implements PickupNotificationRepository {
  constructor(
    private readonly prisma: LegacyPrismaService,
    private readonly clock: BookingClockRecorder,
  ) {}

  claimDue(now: Date, retryAt: Date, emailConfigured = true) {
    const types = emailConfigured
      ? PICKUP_EMAIL_TYPES
      : PICKUP_EMAIL_TYPES.filter(
          (type) =>
            type.startsWith('HANDOVER_RECOVERY_') ||
            type === 'DELIVERY_ETA_RECALCULATE',
        );
    return this.prisma.$queryRaw<PickupEmailEvent[]>`
      WITH due AS (
        SELECT id FROM fulfillment.fulfillment_events
        WHERE processed_at IS NULL AND due_at <= ${now}
          AND event_type IN (${Prisma.join(types)})
        ORDER BY due_at, id LIMIT 20 FOR UPDATE SKIP LOCKED
      )
      UPDATE fulfillment.fulfillment_events e SET due_at = ${retryAt}
      FROM due WHERE e.id = due.id
      RETURNING e.id, e.order_id AS "orderId", e.event_type AS "eventType",
        e.payload_json->>'claimId' AS "claimId", e.appointment_id AS "appointmentId",
        e.payload_json->>'timeWindow' AS "timeWindow", COALESCE(e.delivery_id::text, e.payload_json->>'deliveryId') AS "deliveryId",
        e.dedupe_key AS "dedupeKey", e.payload_json->>'tripId' AS "tripId",
        e.payload_json->>'stopId' AS "stopId", e.created_at AS "createdAt", e.payload_json->>'recoveryId' AS "recoveryId", e.payload_json->>'finalConfirmationId' AS "finalConfirmationId", (e.payload_json->>'delayMinutes')::int AS "delayMinutes", e.payload_json->>'shipperUserId' AS "shipperUserId", e.payload_json->>'tripDate' AS "tripDate", (e.payload_json->>'noticeAttempt')::int AS "noticeAttempt",
        e.payload_json->>'notice' AS "notice", e.payload_json->>'deliveryDate' AS "deliveryDate",
        (e.payload_json->>'waitingDays')::int AS "waitingDays", (e.payload_json->>'orderCount')::int AS "orderCount",
        e.payload_json->>'jewelerUserId' AS "jewelerUserId", e.payload_json->>'workOrderId' AS "workOrderId",
        e.payload_json->>'workOrderNo' AS "workOrderNo"
    `;
  }

  async isHandoverRecoveryStartPending(recoveryId: string) {
    const start = await this.prisma.fulfillment_events.findUnique({
      where: { dedupe_key: 'HANDOVER_RECOVERY_BEGIN:' + recoveryId },
      select: { processed_at: true },
    });
    return Boolean(start && !start.processed_at);
  }

  async defer(event: PickupEmailEvent, dueAt: Date): Promise<void> {
    await this.prisma.fulfillment_events.updateMany({
      where: { id: event.id, processed_at: null },
      data: { due_at: dueAt },
    });
  }

  async finish(event: PickupEmailEvent, now: Date): Promise<void> {
    await this.prisma.fulfillment_events.updateMany({
      where: { id: event.id, processed_at: null },
      data: { processed_at: now },
    });
  }

  async hasUnclaimedRing(claimId: string, orderId: string) {
    const claim = await this.prisma.claims.findFirst({
      where: {
        id: claimId,
        order_id: orderId,
        status: 'READY_FOR_RETURN',
        handover_records: { none: { handover_type: 'AFTER_SALES_RETURN' } },
      },
      select: {
        chain_of_custody_events: {
          orderBy: [{ handoff_at: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { to_holder_type: true },
        },
      },
    });
    return claim?.chain_of_custody_events[0]?.to_holder_type === 'STORE';
  }

  async hasHandover(orderId: string) {
    return Boolean(
      await this.prisma.handover_records.findFirst({
        where: { order_id: orderId, claim_id: null, handover_scope: 'ORDER' },
        select: { id: true },
      }),
    );
  }

  async getCurrentDeliveryDate(orderId: string, appointmentId: string) {
    const appointment = await this.prisma.appointments.findFirst({
      where: {
        id: appointmentId,
        order_id: orderId,
        mode: 'DELIVERY',
        status: 'SCHEDULED',
      },
      select: { scheduled_date: true },
    });
    return appointment?.scheduled_date.toISOString().slice(0, 10);
  }

  async isTripPublished(tripId: string) {
    return Boolean(
      await this.prisma.delivery_trips.findFirst({
        where: { id: tripId, status: { in: ['PUBLISHED', 'IN_PROGRESS'] } },
        select: { id: true },
      }),
    );
  }

  async isDeliveryWindowCurrent(event: PickupEmailEvent) {
    if (!event.tripId) return false;
    return Boolean(
      await this.prisma.delivery_trip_stops.findFirst({
        where: {
          ...(event.stopId && { id: event.stopId }),
          trip_id: event.tripId,
          removed_at: null,
          trip: { status: { in: ['DRAFT', 'PUBLISHED', 'IN_PROGRESS'] } },
          delivery: {
            order_id: event.orderId,
            status: {
              in: [
                'ASSIGNED',
                'READY_FOR_PICKUP',
                'PICKED_UP',
                'OUT_FOR_DELIVERY',
              ],
            },
          },
        },
        select: { id: true },
      }),
    );
  }

  async markDeliveryWindowSent(event: PickupEmailEvent, sentAt: Date) {
    const processed = new Date();
    await this.prisma.$executeRaw`
      UPDATE fulfillment.fulfillment_events
      SET processed_at = ${processed}, payload_json = payload_json || jsonb_build_object('sentAt', ${sentAt.toISOString()}::text)
      WHERE id = ${event.id}::uuid AND processed_at IS NULL
    `;
  }

  async markDeliveryWindowFailed(event: PickupEmailEvent, now: Date) {
    await this.prisma
      .$executeRaw`UPDATE fulfillment.fulfillment_events SET processed_at = ${now},
      payload_json = payload_json || jsonb_build_object('emailFailed', true)
      WHERE id = ${event.id}::uuid AND processed_at IS NULL`;
  }

  async getEtaRoute(event: PickupEmailEvent) {
    if (
      !event.tripId ||
      !(await this.isCurrentEtaSource(this.prisma, event.tripId, event.id))
    )
      return undefined;
    const trip = await this.prisma.delivery_trips.findFirst({
      where: { id: event.tripId, status: 'IN_PROGRESS' },
      include: {
        stops: {
          where: { removed_at: null },
          orderBy: { stop_sequence: 'asc' },
          include: { delivery: true },
        },
      },
    });
    if (!trip) return undefined;
    const served = trip.stops
      .filter(
        ({ delivery }) =>
          delivery.delivered_at ||
          (delivery.failed_at &&
            [
              'RECIPIENT_ABSENT',
              'RECIPIENT_REFUSED',
              'RECIPIENT_UNREACHABLE',
              'QR_NOT_VERIFIED',
            ].includes(delivery.failure_reason ?? '')),
      )
      .sort(
        (a, b) =>
          ((b.delivery.delivered_at ?? b.delivery.failed_at)?.getTime() ?? 0) -
          ((a.delivery.delivered_at ?? a.delivery.failed_at)?.getTime() ?? 0),
      )[0];
    const appointments = await this.prisma.appointments.findMany({
      where: {
        order_id: { in: trip.stops.map(({ delivery }) => delivery.order_id) },
        mode: 'DELIVERY',
        status: { in: ['SCHEDULED', 'COMPLETED'] },
        scheduled_date: trip.trip_date,
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    const origin =
      served &&
      readDeliveryPoint(
        appointments.find(
          ({ order_id }) => order_id === served.delivery.order_id,
        )?.delivery_snapshot_json,
      );
    if (served && !origin) return undefined;
    const stops: DeliveryEtaStop[] = [];
    const clockAt = (time: Date | null) =>
      time
        ? new Date(
            trip.trip_date.toISOString().slice(0, 10) +
              'T' +
              time.toISOString().slice(11, 19) +
              '+07:00',
          )
        : undefined;
    for (const stop of trip.stops) {
      if (stop.delivery.status !== 'OUT_FOR_DELIVERY') continue;
      const appointment = appointments.find(
        (slot) =>
          slot.order_id === stop.delivery.order_id &&
          slot.status === 'SCHEDULED',
      );
      const point = readDeliveryPoint(appointment?.delivery_snapshot_json);
      if (!appointment || !point) break;
      stops.push({
        stopId: stop.id,
        deliveryId: stop.delivery_id,
        orderId: stop.delivery.order_id,
        appointmentId: appointment.id,
        point,
        windowStart:
          stop.window_start ??
          clockAt(stop.delivery.delivery_window_start) ??
          new Date(
            trip.trip_date.toISOString().slice(0, 10) + 'T09:00:00+07:00',
          ),
        windowEnd:
          stop.window_end ??
          clockAt(stop.delivery.delivery_window_end) ??
          new Date(
            trip.trip_date.toISOString().slice(0, 10) + 'T18:00:00+07:00',
          ),
      });
    }
    return { origin, stops };
  }

  async saveEta(
    event: PickupEmailEvent,
    stops: readonly DeliveryEtaStop[],
    now: Date,
  ) {
    const tripId = event.tripId;
    if (!tripId) return;
    await this.prisma.$transaction(async (tx) => {
      const [trip] = await tx.$queryRaw<
        { status: string }[]
      >`SELECT status FROM fulfillment.delivery_trips WHERE id = ${tripId}::uuid FOR UPDATE`;
      if (
        trip?.status !== 'IN_PROGRESS' ||
        !(await this.isCurrentEtaSource(tx, tripId, event.id))
      )
        return;
      for (const stop of stops) {
        if (
          !stop.estimatedArrivalAt ||
          !(await this.isActiveEtaStop(
            tx,
            tripId,
            stop.stopId,
            stop.deliveryId,
            stop.appointmentId,
          ))
        )
          continue;
        const arrival = stop.estimatedArrivalAt;
        const payload = {
          tripId,
          stopId: stop.stopId,
          deliveryId: stop.deliveryId,
          sourceId: event.id,
          estimatedArrivalAt: arrival.toISOString(),
        };
        const key = [stop.stopId, event.id].join(':');
        const previous = await tx.fulfillment_events.findFirst({
          where: {
            appointment_id: stop.appointmentId,
            event_type: 'DELIVERY_ETA',
            payload_json: { path: ['stopId'], equals: stop.stopId },
          },
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          select: { payload_json: true },
        });
        const saved = previous?.payload_json;
        const oldArrival =
          saved &&
          typeof saved === 'object' &&
          !Array.isArray(saved) &&
          typeof saved.estimatedArrivalAt === 'string'
            ? Date.parse(saved.estimatedArrivalAt)
            : NaN;
        const changed =
          Number.isFinite(oldArrival) &&
          Math.abs(arrival.getTime() - oldArrival) >= 5 * 60_000;

        const owner = {
          order_id: stop.orderId,
          appointment_id: stop.appointmentId,
        };
        const near =
          stop.windowEnd &&
          arrival <= stop.windowEnd &&
          arrival.getTime() - now.getTime() >= 30 * 60_000;
        await tx.fulfillment_events.createMany({
          data: [
            {
              ...owner,
              event_type: 'DELIVERY_ETA',
              dedupe_key: 'DELIVERY_ETA:' + key,
              created_at: now,
              processed_at: now,
              payload_json: payload,
            },

            ...(changed
              ? [
                  {
                    ...owner,
                    event_type: 'DELIVERY_ETA_CHANGED',
                    dedupe_key: 'DELIVERY_ETA_CHANGED:' + key,
                    created_at: now,
                    due_at: now,
                    payload_json: payload,
                  },
                ]
              : []),
            ...(near
              ? [
                  {
                    ...owner,
                    event_type: 'DELIVERY_ETA_NEAR',
                    dedupe_key: 'DELIVERY_ETA_NEAR:' + key,
                    created_at: now,
                    due_at: new Date(
                      Math.max(now.getTime(), arrival.getTime() - 45 * 60_000),
                    ),
                    payload_json: payload,
                  },
                ]
              : []),
          ],
          skipDuplicates: true,
        });
      }
    });
  }

  async getCurrentEta(event: PickupEmailEvent) {
    const { tripId, stopId, deliveryId, appointmentId } = event;
    if (!tripId || !stopId || !deliveryId || !appointmentId) return undefined;
    const [job] = await this.prisma.$queryRaw<
      { sourceId: string; estimatedArrivalAt: string }[]
    >`
      SELECT payload_json->>'sourceId' AS "sourceId", payload_json->>'estimatedArrivalAt' AS "estimatedArrivalAt"
      FROM fulfillment.fulfillment_events WHERE id = ${event.id}::uuid
    `;
    if (
      !job ||
      !(await this.isCurrentEtaSource(this.prisma, tripId, job.sourceId)) ||
      !(await this.isActiveEtaStop(
        this.prisma,
        tripId,
        stopId,
        deliveryId,
        appointmentId,
      ))
    )
      return undefined;
    return new Date(job.estimatedArrivalAt);
  }

  private async isCurrentEtaSource(
    db: Prisma.TransactionClient,
    tripId: string,
    eventId: string,
  ) {
    const latest = await db.fulfillment_events.findFirst({
      where: {
        event_type: 'DELIVERY_ETA_RECALCULATE',
        payload_json: { path: ['tripId'], equals: tripId },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    return latest?.id === eventId;
  }

  private async isActiveEtaStop(
    db: Prisma.TransactionClient,
    tripId: string,
    stopId: string,
    deliveryId: string,
    appointmentId: string,
  ) {
    const [stop, appointment, incident] = await Promise.all([
      db.delivery_trip_stops.findFirst({
        where: {
          id: stopId,
          trip_id: tripId,
          delivery_id: deliveryId,
          removed_at: null,
          trip: { status: 'IN_PROGRESS' },
          delivery: { status: 'OUT_FOR_DELIVERY' },
        },
        select: { id: true },
      }),
      db.appointments.findFirst({
        where: { id: appointmentId, status: 'SCHEDULED' },
        select: { id: true },
      }),
      db.fulfillment_events.findFirst({
        where: {
          delivery_id: deliveryId,
          event_type: 'DISPATCH_EXCEPTION',
          processed_at: null,
          payload_json: { path: ['tripId'], equals: tripId },
        },
        select: { id: true },
      }),
    ]);
    return Boolean(stop && appointment && !incident);
  }

  async getDeliveryCutoff(orderId: string, appointmentId: string) {
    const appointment = await this.prisma.appointments.findFirst({
      where: {
        id: appointmentId,
        order_id: orderId,
        mode: 'DELIVERY',
        status: 'SCHEDULED',
      },
      select: {
        scheduled_date: true,
        payment_deadline_at: true,
        payment_hold_started_at: true,
        delivery_snapshot_json: true,
      },
    });
    const snapshot = appointment?.delivery_snapshot_json;
    const deliveryId =
      snapshot &&
      typeof snapshot === 'object' &&
      !Array.isArray(snapshot) &&
      typeof snapshot.redeliveryId === 'string'
        ? snapshot.redeliveryId
        : undefined;
    return appointment?.payment_deadline_at
      ? {
          date: appointment.scheduled_date.toISOString().slice(0, 10),
          cutoffAt: appointment.payment_deadline_at,
          deliveryId,
          holdStartedAt: appointment.payment_hold_started_at ?? undefined,
        }
      : undefined;
  }

  async settleDeliveryCutoff(
    event: PickupEmailEvent,
    now: Date,
    paidInTime: boolean,
  ) {
    if (!event.appointmentId) return this.finish(event, now);
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${event.orderId}::uuid::text, 0))
      `;
      const appointment = await tx.appointments.findFirst({
        where: {
          id: event.appointmentId,
          order_id: event.orderId,
          mode: 'DELIVERY',
          status: 'SCHEDULED',
        },
        select: { id: true },
      });
      if (appointment && !paidInTime) {
        await tx.appointments.update({
          where: { id: appointment.id },
          data: { status: 'CANCELLED' },
        });
        await tx.handover_sessions.updateMany({
          where: {
            appointment_id: appointment.id,
            status: { in: ['CREATED', 'VERIFIED'] },
          },
          data: { status: 'CANCELLED' },
        });
        // B2, B11: the order has no valid booking again, so the 30-day clock runs again.
        await this.clock.record(tx, event.orderId, { type: 'RESUME' }, now);
      }
      await tx.fulfillment_events.updateMany({
        where: { id: event.id, processed_at: null },
        data: {
          processed_at: now,
          payload_json: {
            outcome: !appointment
              ? 'SUPERSEDED'
              : paidInTime
                ? 'PAID_IN_TIME'
                : 'UNPAID_AT_CUTOFF',
          },
        },
      });
    });
  }

  async markRedeliveryInvitationSent(event: PickupEmailEvent, sentAt: Date) {
    await this.prisma.fulfillment_events.updateMany({
      where: { id: event.id, processed_at: null },
      data: {
        processed_at: new Date(),
        payload_json: { sentAt: sentAt.toISOString() },
      },
    });
  }

  async markInvitationSent(
    event: PickupEmailEvent,
    notificationId: string,
    sentAt: Date,
    schedulePickupReminders = true,
    deliveryContactAt?: Date,
  ) {
    const dayMs = 86_400_000;
    await this.prisma.$transaction(async (tx) => {
      const processed = await tx.fulfillment_events.updateMany({
        where: { id: event.id, processed_at: null },
        data: {
          processed_at: new Date(),
          payload_json: {
            notificationId,
            sentAt: sentAt.toISOString(),
            ...(event.claimId && { claimId: event.claimId }),
          },
        },
      });
      if (!processed.count) return;
      if (deliveryContactAt) {
        await tx.fulfillment_events.create({
          data: {
            order_id: event.orderId,
            event_type: 'DELIVERY_DATE_CONTACT_DUE',
            dedupe_key: 'DELIVERY_DATE_CONTACT_DUE:' + event.orderId,
            due_at: deliveryContactAt,
          },
        });
        // B11: the "QC passed, please book" email of a home delivery starts the 30-day clock.
        await this.clock.record(tx, event.orderId, { type: 'START' }, sentAt);
      }
      if (!schedulePickupReminders) return;
      await tx.fulfillment_events.createMany({
        data: [3, 7, 14, 30].map((day) => {
          const type = event.claimId
            ? day === 30
              ? 'CLAIM_PICKUP_REVIEW_30'
              : 'CLAIM_PICKUP_REMINDER_' + day
            : day === 30
              ? 'PICKUP_REVIEW_30'
              : 'PICKUP_REMINDER_' + day;
          return {
            order_id: event.orderId,
            event_type: type,
            dedupe_key: type + ':' + (event.claimId ?? event.orderId),
            ...(event.claimId && { payload_json: { claimId: event.claimId } }),
            due_at: new Date(sentAt.getTime() + day * dayMs),
          };
        }),
        skipDuplicates: true,
      });
    });
  }

  async findCurrentUnclaimedExtension(event: PickupEmailEvent) {
    const requestId = event.dedupeKey?.slice(event.dedupeKey.indexOf(':') + 1);
    const latest = await this.prisma.fulfillment_events.findFirst({
      where: { order_id: event.orderId, event_type: 'UNCLAIMED_DECISION' },
      orderBy: [
        { processed_at: 'desc' },
        { created_at: 'desc' },
        { id: 'desc' },
      ],
      select: { dedupe_key: true, payload_json: true },
    });
    const payload = latest?.payload_json;
    if (
      !requestId ||
      latest?.dedupe_key !== 'UNCLAIMED_DECISION:' + requestId ||
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      payload.decision !== 'EXTEND'
    )
      return undefined;
    const until =
      typeof payload.extendedUntil === 'string'
        ? new Date(payload.extendedUntil)
        : undefined;
    return {
      extendedUntil:
        until && Number.isFinite(until.getTime()) ? until : undefined,
    };
  }

  async openReview(event: PickupEmailEvent, now: Date) {
    if (event.claimId) {
      await this.prisma.claim_events.createMany({
        data: [
          {
            id: event.id,
            claim_id: event.claimId,
            event_type: 'RESOLUTION',
            decision_code: 'UNCLAIMED_REVIEW_30',
            occurred_at: now,
          },
        ],
        skipDuplicates: true,
      });
      return;
    }
    await this.prisma.fulfillment_events.upsert({
      where: { dedupe_key: 'PICKUP_MANAGER_CASE:' + event.orderId },
      create: {
        order_id: event.orderId,
        event_type: 'PICKUP_MANAGER_CASE',
        dedupe_key: 'PICKUP_MANAGER_CASE:' + event.orderId,
        processed_at: now,
      },
      update: {},
    });
  }
}

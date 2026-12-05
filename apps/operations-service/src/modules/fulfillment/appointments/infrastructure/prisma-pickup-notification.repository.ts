import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  PICKUP_EMAIL_TYPES,
  type PickupEmailEvent,
  type PickupNotificationRepository,
} from '../application/pickup-notification.repository';

@Injectable()
export class PrismaPickupNotificationRepository implements PickupNotificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  claimDue(now: Date, retryAt: Date) {
    return this.prisma.$queryRaw<PickupEmailEvent[]>`
      WITH due AS (
        SELECT id FROM fulfillment.fulfillment_events
        WHERE processed_at IS NULL AND due_at <= ${now}
          AND event_type IN (${Prisma.join(PICKUP_EMAIL_TYPES)})
        ORDER BY due_at, id LIMIT 20 FOR UPDATE SKIP LOCKED
      )
      UPDATE fulfillment.fulfillment_events e SET due_at = ${retryAt}
      FROM due WHERE e.id = due.id
      RETURNING e.id, e.order_id AS "orderId", e.event_type AS "eventType",
        e.payload_json->>'claimId' AS "claimId", e.appointment_id AS "appointmentId",
        e.payload_json->>'timeWindow' AS "timeWindow", e.delivery_id AS "deliveryId",
        e.dedupe_key AS "dedupeKey", e.payload_json->>'tripId' AS "tripId",
        e.payload_json->>'shipperUserId' AS "shipperUserId", e.payload_json->>'tripDate' AS "tripDate"
    `;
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

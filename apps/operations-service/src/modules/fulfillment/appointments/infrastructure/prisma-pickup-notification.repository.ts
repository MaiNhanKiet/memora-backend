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
      RETURNING e.id, e.order_id AS "orderId", e.event_type AS "eventType"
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

  async hasHandover(orderId: string) {
    return Boolean(
      await this.prisma.handover_records.findFirst({
        where: { order_id: orderId, claim_id: null, handover_scope: 'ORDER' },
        select: { id: true },
      }),
    );
  }

  async markInvitationSent(
    event: PickupEmailEvent,
    notificationId: string,
    sentAt: Date,
  ) {
    const dayMs = 86_400_000;
    await this.prisma.$transaction(async (tx) => {
      const processed = await tx.fulfillment_events.updateMany({
        where: { id: event.id, processed_at: null },
        data: {
          processed_at: new Date(),
          payload_json: { notificationId, sentAt: sentAt.toISOString() },
        },
      });
      if (!processed.count) return;
      await tx.fulfillment_events.createMany({
        data: [3, 7, 14, 30].map((day) => {
          const type =
            day === 30 ? 'PICKUP_REVIEW_30' : 'PICKUP_REMINDER_' + day;
          return {
            order_id: event.orderId,
            event_type: type,
            dedupe_key: type + ':' + event.orderId,
            due_at: new Date(sentAt.getTime() + day * dayMs),
          };
        }),
        skipDuplicates: true,
      });
    });
  }

  async openReview(event: PickupEmailEvent, now: Date) {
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

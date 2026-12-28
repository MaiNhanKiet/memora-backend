import { ConflictException, Injectable } from '@nestjs/common';
import type {
  appointments,
  Prisma,
} from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  PickupAppointmentRepository,
  SetPickupDate,
} from '../application/pickup-appointment.repository';

@Injectable()
export class PrismaPickupAppointmentRepository implements PickupAppointmentRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async listOnDate(date: string, skip: number, take: number) {
    const where = {
      mode: 'PICKUP',
      scheduled_date: new Date(`${date}T00:00:00.000Z`),
      status: { in: ['SCHEDULED', 'COMPLETED'] },
    };
    const [rows, total] = await Promise.all([
      this.prisma.appointments.findMany({
        where,
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip,
        take,
      }),
      this.prisma.appointments.count({ where }),
    ]);
    const sessions = rows.length
      ? await this.prisma.handover_sessions.findMany({
          where: {
            order_id: { in: rows.map((row) => row.order_id) },
            claim_id: null,
            handover_type: 'SALE_PICKUP',
          },
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          select: { order_id: true, status: true },
        })
      : [];
    const latest = new Map<string, string>();
    for (const session of sessions)
      if (session.order_id && !latest.has(session.order_id))
        latest.set(session.order_id, session.status);
    return {
      rows: rows.map((row) => ({
        appointmentId: row.id,
        orderId: row.order_id,
        date,
        status: row.status,
        handoverStatus: latest.get(row.order_id) ?? 'NONE',
      })),
      total,
    };
  }

  async getActive(orderId: string) {
    const row = await this.active(this.prisma, orderId);
    return row ? this.summary(row) : undefined;
  }

  async getFollowUps(orderIds: string[]) {
    const [appointments, events] = await Promise.all([
      this.prisma.appointments.findMany({
        where: {
          order_id: { in: orderIds },
          mode: 'PICKUP',
          status: 'SCHEDULED',
        },
      }),
      this.prisma.fulfillment_events.findMany({
        where: {
          order_id: { in: orderIds },
          event_type: {
            in: [
              'PICKUP_READY_EMAIL',
              'PICKUP_MANAGER_CASE',
              'UNCLAIMED_DECISION',
              'DELIVERY_PICKUP_READY',
            ],
          },
          processed_at: { not: null },
        },
      }),
    ]);
    const byOrder = new Map(appointments.map((row) => [row.order_id, row]));
    const emails = new Map(
      events
        .filter(
          (row) =>
            row.event_type === 'PICKUP_READY_EMAIL' ||
            row.event_type === 'DELIVERY_PICKUP_READY',
        )
        .sort(
          (left, right) =>
            Number(left.event_type === 'DELIVERY_PICKUP_READY') -
            Number(right.event_type === 'DELIVERY_PICKUP_READY'),
        )
        .map((row) => [row.order_id, row.payload_json]),
    );
    const reviews = new Map(
      events
        .filter((row) => row.event_type === 'PICKUP_MANAGER_CASE')
        .map((row) => [row.order_id, row.processed_at]),
    );
    const extensions = new Map<string, Date | undefined>();
    for (const row of events
      .filter((event) => event.event_type === 'UNCLAIMED_DECISION')
      .sort(
        (left, right) =>
          (left.processed_at?.getTime() ?? 0) -
          (right.processed_at?.getTime() ?? 0),
      )) {
      const payload = row.payload_json;
      const object =
        payload && typeof payload === 'object' && !Array.isArray(payload)
          ? payload
          : {};
      const until =
        object.decision === 'EXTEND' && typeof object.extendedUntil === 'string'
          ? new Date(object.extendedUntil)
          : undefined;
      extensions.set(
        row.order_id,
        until && Number.isFinite(until.getTime()) ? until : undefined,
      );
    }
    return orderIds.map((orderId) => {
      const appointment = byOrder.get(orderId);
      const email = emails.get(orderId);
      const sentAt =
        email &&
        typeof email === 'object' &&
        !Array.isArray(email) &&
        typeof email.sentAt === 'string' &&
        !Number.isNaN(Date.parse(email.sentAt))
          ? email.sentAt
          : undefined;
      return {
        orderId,
        appointment: appointment && {
          ...this.summary(appointment),
          createdAt: appointment.created_at,
        },
        readyEmailSentAt: sentAt,
        managerReviewAt: reviews.get(orderId) ?? undefined,
        extendedUntil: extensions.get(orderId),
      };
    });
  }

  schedule(input: SetPickupDate) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('pickup:' || ${input.orderId}::uuid::text, 0))`;
      const handover = await tx.handover_records.findFirst({
        where: {
          order_id: input.orderId,
          claim_id: null,
          handover_scope: 'ORDER',
        },
        select: { id: true },
      });
      const blocked = await tx.fulfillment_events.findFirst({
        where: {
          order_id: input.orderId,
          event_type: 'ORDER_CANCELLATION_STARTED',
        },
        select: { id: true },
      });
      if (handover || blocked)
        throw new ConflictException(
          'Order is no longer open for pickup scheduling',
        );
      const current = await this.active(tx, input.orderId);
      if ((current?.id ?? null) !== input.expectedId)
        throw new ConflictException('Pickup appointment changed');
      if (current) {
        const previousDate = current.scheduled_date.toISOString().slice(0, 10);
        if (previousDate === input.date) return this.summary(current);
        if (input.customerIdentityId && previousDate <= input.today)
          throw new ConflictException(
            'Ask Store Staff to reschedule this appointment',
          );
        await tx.appointments.update({
          where: { id: current.id },
          data: { status: 'SUPERSEDED' },
        });
        await tx.handover_sessions.updateMany({
          where: {
            order_id: input.orderId,
            handover_type: 'SALE_PICKUP',
            claim_id: null,
            status: { in: ['CREATED', 'VERIFIED'] },
          },
          data: { status: 'CANCELLED' },
        });
      }
      const booked = await tx.appointments.create({
        data: {
          order_id: input.orderId,
          mode: 'PICKUP',
          scheduled_date: new Date(input.date),
          created_by_user_id: input.staffUserId,
          created_by_customer_identity_id: input.customerIdentityId,
        },
      });
      await tx.fulfillment_events.create({
        data: {
          order_id: input.orderId,
          appointment_id: booked.id,
          event_type: current ? 'PICKUP_RESCHEDULED' : 'PICKUP_SCHEDULED',
          dedupe_key: 'pickup:appointment:' + booked.id,
          payload_json: {
            previousAppointmentId: current?.id ?? null,
            reason: input.reason ?? null,
          },
        },
      });
      return this.summary(booked);
    });
  }

  private active(tx: Prisma.TransactionClient, orderId: string) {
    return tx.appointments.findFirst({
      where: { order_id: orderId, mode: 'PICKUP', status: 'SCHEDULED' },
    });
  }

  private summary(row: appointments) {
    return {
      appointmentId: row.id,
      date: row.scheduled_date.toISOString().slice(0, 10),
      status: row.status,
    };
  }
}

import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type {
  DecideDeliveryChangeRequest,
  DeliveryChangeAddress,
  DeliveryChangeDetail,
  DeliveryChangeRecipient,
  DeliveryChangeStatus,
  RequestDeliveryChangeRequest,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { DeliveryChangeRepository } from '../application/delivery-change.use-cases';
import {
  DELIVERY_FEASIBILITY,
  readDeliveryPoint,
  type DeliveryFeasibility,
} from '../application/delivery-feasibility.port';

const EVENT = 'DELIVERY_CHANGE_REQUESTED';

function jsonObject(value: Prisma.JsonValue | undefined) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}

function readAddress(value: Prisma.JsonValue | undefined) {
  const address = jsonObject(value);
  const point = readDeliveryPoint(address);
  if (
    !point ||
    typeof address.street !== 'string' ||
    typeof address.city !== 'string'
  )
    return undefined;
  return {
    ...point,
    street: address.street,
    city: address.city,
    ward: typeof address.ward === 'string' ? address.ward : undefined,
    district:
      typeof address.district === 'string' ? address.district : undefined,
    wardCode:
      typeof address.wardCode === 'string' ? address.wardCode : undefined,
  };
}

function readRecipient(value: Prisma.JsonValue | undefined) {
  const recipient = jsonObject(value);
  return typeof recipient.name === 'string' &&
    typeof recipient.phone === 'string'
    ? { name: recipient.name, phone: recipient.phone }
    : undefined;
}

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function statusFrom(row: {
  payload_json: Prisma.JsonValue;
  appointment_id: string | null;
}): DeliveryChangeStatus {
  const { requestId, status } = jsonObject(row.payload_json);
  if (
    typeof requestId !== 'string' ||
    (status !== 'PENDING' && status !== 'APPROVED' && status !== 'REJECTED')
  )
    throw new ConflictException('Delivery change status is invalid');
  return { requestId, status, appointmentId: row.appointment_id ?? undefined };
}

@Injectable()
export class PrismaDeliveryChangeRepository implements DeliveryChangeRepository {
  constructor(
    private readonly prisma: LegacyPrismaService,
    @Inject(DELIVERY_FEASIBILITY) private readonly routes: DeliveryFeasibility,
  ) {}

  async findForOrder(orderId: string) {
    const [latest, approved] = await Promise.all([
      this.prisma.fulfillment_events.findFirst({
        where: { order_id: orderId, event_type: EVENT },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      }),
      this.readApproved(this.prisma, orderId),
    ]);
    return { latest: latest ? statusFrom(latest) : undefined, approved };
  }

  async list(orderId: string): Promise<DeliveryChangeDetail[]> {
    const rows = await this.prisma.fulfillment_events.findMany({
      where: { order_id: orderId, event_type: EVENT },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    return rows.map((row) => {
      const payload = jsonObject(row.payload_json);
      const decided = payload.status !== 'PENDING';
      return {
        ...statusFrom(row),
        address: readAddress(payload.address),
        recipient: readRecipient(payload.recipient),
        createdAt: row.created_at.toISOString(),
        decidedAt:
          decided && row.processed_at
            ? row.processed_at.toISOString()
            : undefined,
        decidedBy:
          decided && typeof payload.decisionBy === 'string'
            ? payload.decisionBy
            : undefined,
        decisionReason:
          decided && typeof payload.reason === 'string'
            ? payload.reason
            : undefined,
      };
    });
  }

  async request(
    input: Omit<RequestDeliveryChangeRequest, 'actor'>,
    ownerId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, input.orderId);
      const key = `delivery-change:${input.orderId}:${input.requestId}`;
      const requestHash = digest([
        input.address,
        input.recipient,
        input.expectedAppointmentId,
        ownerId,
      ]);
      const existing = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: key },
      });
      if (existing) {
        if (jsonObject(existing.payload_json).requestHash !== requestHash)
          throw new ConflictException(
            'The same delivery change request has different data',
          );
        return statusFrom(existing);
      }
      const appointment = await this.lockAppointment(
        tx,
        input.orderId,
        input.expectedAppointmentId,
      );
      const pending = await tx.fulfillment_events.findFirst({
        where: {
          order_id: input.orderId,
          event_type: EVENT,
          payload_json: { path: ['status'], equals: 'PENDING' },
        },
        select: { id: true },
      });
      if (pending)
        throw new ConflictException(
          'The order already has a pending delivery change',
        );
      const created = await tx.fulfillment_events.create({
        data: {
          order_id: input.orderId,
          appointment_id: appointment?.id,
          event_type: EVENT,
          dedupe_key: key,
          payload_json: {
            requestId: input.requestId,
            ownerId,
            requestHash,
            status: 'PENDING',
            ...(input.address && { address: { ...input.address } }),
            ...(input.recipient && { recipient: { ...input.recipient } }),
          },
        },
      });
      return statusFrom(created);
    });
  }

  async decide(
    input: Omit<DecideDeliveryChangeRequest, 'actor'>,
    staffId: string,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await this.lockOrder(tx, input.orderId);
        const pending = await tx.fulfillment_events.findUnique({
          where: {
            dedupe_key: `delivery-change:${input.orderId}:${input.requestId}`,
          },
        });
        if (!pending)
          throw new NotFoundException('Delivery change request not found');
        const payload = jsonObject(pending.payload_json);
        const decisionHash = digest([
          input.decision,
          input.reason,
          input.expectedAppointmentId,
          staffId,
        ]);
        if (payload.status !== 'PENDING') {
          if (payload.decisionHash !== decisionHash)
            throw new ConflictException('Delivery change was already decided');
          return statusFrom(pending);
        }
        if (
          (pending.appointment_id ?? undefined) !== input.expectedAppointmentId
        )
          throw new ConflictException('The delivery schedule has changed');
        const selectedAddress = readAddress(payload.address);
        const selectedRecipient = readRecipient(payload.recipient);
        const prior = await this.readApproved(tx, input.orderId);
        const address = selectedAddress ?? prior?.address;
        const recipient = selectedRecipient ?? prior?.recipient;
        if (input.decision === 'APPROVE') {
          const appointment = await this.lockAppointment(
            tx,
            input.orderId,
            input.expectedAppointmentId,
          );
          await this.applyChanges(
            tx,
            input.orderId,
            appointment,
            selectedAddress,
            selectedRecipient,
          );
        }
        const saved = await tx.fulfillment_events.update({
          where: { id: pending.id },
          data: {
            processed_at: new Date(),
            payload_json: {
              ...payload,
              decisionHash,
              decisionBy: staffId,
              reason: input.reason,
              status: input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
              ...(input.decision === 'APPROVE' && {
                effective: {
                  ...(address && { address: { ...address } }),
                  ...(recipient && { recipient: { ...recipient } }),
                },
              }),
            },
          },
        });
        return statusFrom(saved);
      },
      { timeout: 8000 },
    );
  }

  private async applyChanges(
    tx: Prisma.TransactionClient,
    orderId: string,
    appointment: Awaited<
      ReturnType<PrismaDeliveryChangeRepository['lockAppointment']>
    >,
    address?: DeliveryChangeAddress,
    recipient?: DeliveryChangeRecipient,
  ) {
    const published = await tx.delivery_trip_stops.findFirst({
      where: {
        removed_at: null,
        delivery: { order_id: orderId, claim_id: null },
        trip: { status: { in: ['PUBLISHED', 'IN_PROGRESS'] } },
      },
      select: { id: true },
    });
    if (published)
      throw new ConflictException(
        'Cancel the published trip before changing its delivery details',
      );
    if (address && appointment) {
      const day = appointment.scheduled_date.toISOString().slice(0, 10);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'fulfillment:delivery-date:' + day}, 0))`;
      const [roster, bookings] = await Promise.all([
        tx.delivery_trips.findMany({
          where: { trip_date: appointment.scheduled_date, status: 'DRAFT' },
          select: { capacity: true },
        }),
        tx.appointments.findMany({
          where: {
            scheduled_date: appointment.scheduled_date,
            mode: 'DELIVERY',
            status: 'SCHEDULED',
            order_id: { not: orderId },
          },
          select: { delivery_snapshot_json: true },
        }),
      ]);
      const points = bookings.map((slot) => {
        const point = readDeliveryPoint(slot.delivery_snapshot_json);
        if (!point)
          throw new ConflictException(
            'A scheduled delivery is missing its location',
          );
        return point;
      });
      if (
        !(await this.routes.canFit(
          [...points, address],
          roster.map(({ capacity }) => capacity),
        ))
      )
        throw new ConflictException(
          'The changed address cannot be served on the selected date',
        );
    }
    if (appointment) {
      const snapshot = jsonObject(appointment.delivery_snapshot_json);
      await tx.appointments.update({
        where: { id: appointment.id },
        data: {
          delivery_snapshot_json: {
            ...snapshot,
            ...(address && {
              latitude: address.latitude,
              longitude: address.longitude,
              address: { ...address },
            }),
            ...(recipient && {
              recipientName: recipient.name,
              recipientPhone: recipient.phone,
            }),
          },
        },
      });
      await tx.handover_sessions.updateMany({
        where: {
          appointment_id: appointment.id,
          status: { in: ['CREATED', 'VERIFIED'] },
        },
        data: { status: 'CANCELLED' },
      });
    }
    await tx.deliveries.updateMany({
      where: {
        order_id: orderId,
        claim_id: null,
        status: { in: ['CREATED', 'ASSIGNED'] },
      },
      data: {
        ...(address && { address_snapshot_json: { ...address } }),
        ...(recipient && {
          recipient_name: recipient.name,
          recipient_phone: recipient.phone,
        }),
        handover_session_id: null,
      },
    });
  }

  private async lockAppointment(
    tx: Prisma.TransactionClient,
    orderId: string,
    expected?: string,
  ) {
    const appointment = await tx.appointments.findFirst({
      where: { order_id: orderId, status: 'SCHEDULED' },
      select: {
        id: true,
        mode: true,
        scheduled_date: true,
        delivery_snapshot_json: true,
      },
    });
    if (
      appointment?.id !== expected ||
      (appointment && appointment.mode !== 'DELIVERY')
    )
      throw new ConflictException('The delivery schedule has changed');
    return appointment;
  }

  private async lockOrder(tx: Prisma.TransactionClient, orderId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
    const blocked = await tx.fulfillment_events.findFirst({
      where: { order_id: orderId, event_type: 'ORDER_CANCELLATION_STARTED' },
      select: { id: true },
    });
    if (blocked)
      throw new ConflictException(
        'Order is no longer open for delivery changes',
      );
  }

  private async readApproved(tx: Prisma.TransactionClient, orderId: string) {
    const approved = await tx.fulfillment_events.findFirst({
      where: {
        order_id: orderId,
        event_type: EVENT,
        payload_json: { path: ['status'], equals: 'APPROVED' },
      },
      orderBy: [{ processed_at: 'desc' }, { id: 'desc' }],
    });
    if (!approved) return undefined;
    const effective = jsonObject(jsonObject(approved.payload_json).effective);
    return {
      approvalId: approved.id,
      address: readAddress(effective.address),
      recipient: readRecipient(effective.recipient),
    };
  }
}

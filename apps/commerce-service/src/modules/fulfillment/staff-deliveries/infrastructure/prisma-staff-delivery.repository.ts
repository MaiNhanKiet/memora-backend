import { Injectable } from '@nestjs/common';
import {
  STAFF_DELIVERY_REASONS,
  type DeliveryShift,
  type DeliveryState,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import { DELIVERY_PLAN_TRANSACTION } from '../../../shared/deliveries/lock-delivery-plan';
import {
  endDeliveries,
  lockBooking,
} from '../../../shared/deliveries/settle-hold';
import { lockOrder } from '../../../shared/orders/lock-order';
import { Refusal } from '../../../shared/refusal';
import type { V3Client } from '../../../shared/v3-client';
import { readAddress } from '../../shared/infrastructure/delivery-stops';
import type {
  DeliveryFilter,
  ListedDelivery,
  StaffDeliveryRepository,
} from '../application/staff-delivery.repository';

const WITH_ORDER = {
  orders: true,
  delivery_trips: { select: { id: true, trip_code: true } },
} as const;

type Row = Prisma.deliveriesGetPayload<{ include: typeof WITH_ORDER }>;
type Cancel = StaffDeliveryRepository['cancel'];

@Injectable()
export class PrismaStaffDeliveryRepository implements StaffDeliveryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    filter: DeliveryFilter,
    page: { skip: number; take: number },
  ): Promise<{ items: ListedDelivery[]; total: number }> {
    const where = toWhere(filter);
    const [rows, total] = await Promise.all([
      this.prisma.deliveries.findMany({
        where,
        include: WITH_ORDER,
        orderBy: [
          { delivery_date: 'desc' },
          { created_at: 'desc' },
          { id: 'desc' },
        ],
        ...page,
      }),
      this.prisma.deliveries.count({ where }),
    ]);
    return { items: rows.map(toListed), total };
  }

  cancel({
    deliveryId,
    reason,
    actorUserId,
    now,
  }: Parameters<Cancel>[0]): ReturnType<Cancel> {
    return this.prisma.$transaction(async (tx) => {
      const { orderId } = await requireDelivery(tx, deliveryId);
      await lockOrder(tx, orderId);
      const booking = await lockBooking(tx, orderId);
      if (booking?.id !== deliveryId) {
        const delivery = await requireDelivery(tx, deliveryId);
        if (delivery.status === 'CANCELLED') return { delivery, isNew: false };
        throw new Refusal(STAFF_DELIVERY_REASONS.NOT_BOOKED);
      }
      const { shortenedTrip } = await endDeliveries(tx, {
        orderId,
        statuses: ['BOOKED'],
        now,
      });
      await recordAudit(tx, {
        actorUserId,
        action: 'DELIVERY_CANCELLED_BY_STORE',
        entityType: 'deliveries',
        entityId: deliveryId,
        changes: { status: ['BOOKED', 'CANCELLED'], reason },
      });
      const delivery = await requireDelivery(tx, deliveryId);
      return { delivery, isNew: true, shortenedTrip };
    }, DELIVERY_PLAN_TRANSACTION);
  }
}

function toWhere({
  status,
  from,
  to,
  search,
}: DeliveryFilter): Prisma.deliveriesWhereInput {
  const text = { contains: search, mode: 'insensitive' } as const;
  return {
    status,
    delivery_date: {
      gte: from && toDateColumn(from),
      lte: to && toDateColumn(to),
    },
    orders: search
      ? {
          OR: [
            { order_code: text },
            { recipient_name: text },
            { recipient_phone: text },
          ],
        }
      : undefined,
  };
}

async function requireDelivery(
  db: V3Client,
  deliveryId: string,
): Promise<ListedDelivery> {
  const row = await db.deliveries.findUnique({
    where: { id: deliveryId },
    include: WITH_ORDER,
  });
  if (!row) throw new Refusal(STAFF_DELIVERY_REASONS.NOT_FOUND);
  return toListed(row);
}

function toListed({ orders: order, delivery_trips: trip, ...row }: Row) {
  return {
    id: row.id,
    orderId: order.id,
    orderCode: order.order_code,
    customerId: order.customer_id,
    recipientName: order.recipient_name,
    recipientPhone: order.recipient_phone,
    address: order.delivery_address
      ? readAddress(order.delivery_address).address
      : undefined,
    date: dayOf(row.delivery_date),
    shift: row.shift as DeliveryShift,
    status: row.status as DeliveryState,
    trip: trip ? { id: trip.id, code: trip.trip_code } : undefined,
    stopNo: row.stop_no ?? undefined,
    arrivesAt: row.estimated_arrival_at ?? undefined,
    deliveredAt: row.delivered_at ?? undefined,
    failureReason: row.failure_reason ?? undefined,
    faultParty: row.fault_party ?? undefined,
    returnedAt: row.returned_at ?? undefined,
    createdAt: row.created_at,
  };
}

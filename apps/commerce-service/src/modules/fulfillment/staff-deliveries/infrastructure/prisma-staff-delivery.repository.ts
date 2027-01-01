import { Injectable } from '@nestjs/common';
import {
  SHIPPER_TRIP_REASONS,
  STAFF_DELIVERY_REASONS,
  type DeliveryShift,
  type DeliveryState,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import { isStoreOnly } from '../../../shared/deliveries/customer-failures';
import { CANCELLED_BY_STORE } from '../../../shared/deliveries/store-cancellations';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import { withdrawRequest } from '../../../shared/deliveries/delivery-requests';
import {
  endDeliveries,
  lockBooking,
} from '../../../shared/deliveries/settle-hold';
import { lockOrder } from '../../../shared/orders/lock-order';
import { Refusal } from '../../../shared/refusal';
import type { V3Client } from '../../../shared/v3-client';
import { refused } from '../../shared/application/fulfillment-input';
import {
  isDamageReported,
  type DeliveryRecord,
} from '../../shared/domain/delivery-record';
import {
  readDeliveryRecords,
  RECORDS,
} from '../../shared/infrastructure/delivery-records';
import { readAddress } from '../../shared/infrastructure/delivery-stops';
import { failOrder } from '../../shared/infrastructure/fail-order';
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
type NoteNewCode = StaffDeliveryRepository['noteNewCode'];
type TakeBack = StaffDeliveryRepository['takeBack'];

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
    const records = await readDeliveryRecords(
      this.prisma,
      rows.map(({ id }) => id),
    );
    return {
      items: rows.map((row) => toListed(row, records.get(row.id))),
      total,
    };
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
      await withdrawRequest(tx, { orderId, now, actorUserId });
      await recordAudit(tx, {
        actorUserId,
        action: CANCELLED_BY_STORE,
        entityType: 'deliveries',
        entityId: deliveryId,
        changes: { status: ['BOOKED', 'CANCELLED'], reason },
      });
      const delivery = await requireDelivery(tx, deliveryId);
      return { delivery, isNew: true, shortenedTrip };
    }, DELIVERY_PLAN_TRANSACTION);
  }

  noteNewCode({
    deliveryId,
    actorUserId,
  }: Parameters<NoteNewCode>[0]): ReturnType<NoteNewCode> {
    return this.prisma.$transaction(async (tx) => {
      await lockDeliveryPlan(tx);
      const delivery = await requireDelivery(tx, deliveryId);
      if (delivery.status !== 'OUT_FOR_DELIVERY') {
        throw new Refusal(SHIPPER_TRIP_REASONS.NOT_ON_THE_WAY);
      }
      await recordAudit(tx, {
        actorUserId,
        action: 'DELIVERY_CODE_RENEWED',
        entityType: 'deliveries',
        entityId: deliveryId,
      });
      return delivery;
    }, DELIVERY_PLAN_TRANSACTION);
  }

  takeBack({
    deliveryId,
    condition,
    faultParty,
    note,
    byStoreStaff,
    maxFailures,
    actorUserId,
    now,
  }: Parameters<TakeBack>[0]): ReturnType<TakeBack> {
    return this.prisma.$transaction(async (tx) => {
      const { orderId } = await requireDelivery(tx, deliveryId);
      const { order } = await lockOrder(tx, orderId);
      await lockDeliveryPlan(tx);
      const before = await requireDelivery(tx, deliveryId);
      if (before.status !== 'FAILED' && before.status !== 'REJECTED') {
        throw new Refusal(STAFF_DELIVERY_REASONS.NOT_FAILED);
      }
      const fault = faultParty ?? before.faultParty;
      if (before.returnedAt) {
        const said = before.record?.back;
        const isSame =
          said?.condition === condition &&
          said.note === note &&
          before.faultParty === fault;
        if (isSame) return { delivery: before };
        throw new Refusal(STAFF_DELIVERY_REASONS.ALREADY_BACK);
      }
      if (byStoreStaff && (!fault || isDamageReported(before.record))) {
        throw new Refusal(STAFF_DELIVERY_REASONS.NEEDS_MANAGER);
      }
      if (!fault) {
        throw refused(
          'faultParty',
          'cần cho biết lỗi thuộc về khách hay MEMORA',
          STAFF_DELIVERY_REASONS.DATA_INVALID,
        );
      }
      await tx.deliveries.update({
        where: { id: deliveryId },
        data: {
          returned_at: now,
          returned_to_user_id: actorUserId,
          fault_party: fault,
          updated_at: now,
        },
      });
      await recordAudit(tx, {
        actorUserId,
        action: RECORDS.RETURNED,
        entityType: 'deliveries',
        entityId: deliveryId,
        changes: {
          returned_at: [null, now.toISOString()],
          condition,
          note,
          ...(fault !== before.faultParty && {
            fault_party: [before.faultParty ?? null, fault],
          }),
        },
      });
      const delivery = await requireDelivery(tx, deliveryId);
      // Rejected rings wait for a decision already; a cancelled order waits for nothing.
      if (order.status !== 'READY_FOR_FULFILLMENT') return { delivery };
      if (condition !== 'INTACT') {
        await failOrder(tx, order, { actorUserId, now });
        return { delivery };
      }
      const { orderCode, customerId } = delivery;
      return {
        delivery,
        ringsBack: {
          order: { orderId, orderCode, customerId },
          deliveryId,
          isStoreOnly: await isStoreOnly(tx, orderId, maxFailures),
        },
      };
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
  const records = await readDeliveryRecords(db, [deliveryId]);
  return toListed(row, records.get(deliveryId));
}

function toListed(
  { orders: order, delivery_trips: trip, ...row }: Row,
  record: DeliveryRecord | undefined,
): ListedDelivery {
  return {
    id: row.id,
    orderId: order.id,
    orderCode: order.order_code,
    customerId: order.customer_id,
    recipientName: order.recipient_name,
    recipientPhone: order.recipient_phone ?? undefined,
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
    record,
  };
}

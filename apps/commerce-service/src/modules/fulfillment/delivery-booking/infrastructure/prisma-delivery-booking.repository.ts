import { Injectable } from '@nestjs/common';
import {
  DELIVERY_REASONS,
  type DeliveryShift,
  type DeliveryState,
} from '@app/contracts';
import type {
  deliveries,
  orders,
  payments,
  Prisma,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import { endDeliveries } from '../../../shared/deliveries/settle-hold';
import { lockOrder } from '../../../shared/orders/lock-order';
import { remainingOf } from '../../../shared/orders/remaining';
import { Refusal } from '../../../shared/refusal';
import { planStops } from '../../shared/domain/plan-stops';
import type { WorkSchedules } from '../../shared/domain/work-schedule';
import {
  readPoint,
  readStops,
} from '../../shared/infrastructure/delivery-stops';
import { readSchedules } from '../../shared/infrastructure/work-schedules';
import type {
  DayStops,
  DeliveryBookingRepository,
} from '../application/delivery-booking.repository';
import {
  chosenBefore,
  currentDelivery,
  holdEnd,
  openDays,
  pickingRefusal,
  type DeliveryChoice,
  type OrderToDeliver,
  type StoredDelivery,
} from '../domain/delivery-choice';

type Choose = DeliveryBookingRepository['choose'];

@Injectable()
export class PrismaDeliveryBookingRepository implements DeliveryBookingRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(
    orderId: string,
    customerId: string,
  ): Promise<OrderToDeliver | undefined> {
    const order = await this.prisma.orders.findFirst({
      where: { id: orderId, customer_id: customerId },
    });
    if (!order) return undefined;
    const rows = await this.prisma.payments.findMany({
      where: { order_id: orderId },
    });
    return readOrder(this.prisma, order, rows);
  }

  async stopsOn(
    dates: readonly string[],
    exceptOrderId: string,
  ): Promise<DayStops[]> {
    const from = dates[0];
    if (!from) return [];
    const stops = await readStops(this.prisma, {
      from,
      to: dates.at(-1),
      exceptOrderId,
    });
    return dates.map((date) => ({
      date,
      stops: stops.filter((stop) => stop.date === date),
    }));
  }

  schedules(
    shipperUserIds: readonly string[],
    from: string,
  ): Promise<WorkSchedules> {
    return readSchedules(this.prisma, shipperUserIds, from);
  }

  choose({
    orderId,
    customerId,
    choice,
    rules,
    shipperUserIds,
    roads,
    clock,
  }: Parameters<Choose>[0]): ReturnType<Choose> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockOrder(tx, orderId);
      await lockDeliveryPlan(tx);
      const now = clock();
      const order = await readOrder(tx, locked.order, locked.payments);
      const known = chosenBefore(order, choice, now);
      if (known) return { delivery: known, isNew: false };
      const refusal = pickingRefusal(order, rules, now);
      if (refusal || !order.point) {
        throw new Refusal(refusal ?? DELIVERY_REASONS.NOT_OPEN);
      }
      const { date, shift } = choice;
      if (!openDays(now, rules).includes(date)) {
        throw new Refusal(DELIVERY_REASONS.DAY_NOT_BOOKABLE);
      }
      const stops = [
        ...(await readStops(tx, {
          from: date,
          to: date,
          exceptOrderId: orderId,
        })),
        { orderId, shift, point: order.point },
      ];
      if (!roads.covers(stops.map(({ point }) => point))) return undefined;
      const plan = planStops(date, stops, {
        schedules: await readSchedules(tx, shipperUserIds, date),
        shipperUserIds,
        stopMinutes: rules.stopMinutes,
        roads,
      });
      if (plan.unplaced.length) throw new Refusal(DELIVERY_REASONS.DAY_FULL);
      const holdExpiresAt = order.isPaidInFull
        ? undefined
        : holdEnd(order, date, rules, now);
      // The QR of the hold that ended is still being checked at PayOS.
      if (holdExpiresAt && holdExpiresAt <= now) {
        throw new Refusal(DELIVERY_REASONS.TRY_AGAIN);
      }
      const delivery = await save(tx, order, {
        choice,
        holdExpiresAt,
        customerId,
        now,
      });
      return { delivery, isNew: true };
    }, DELIVERY_PLAN_TRANSACTION);
  }
}

/** With `holdExpiresAt` a hold, without it a booking. It takes the place of what was there. */
async function save(
  tx: Prisma.TransactionClient,
  order: OrderToDeliver,
  {
    choice: { date, shift },
    holdExpiresAt,
    customerId,
    now,
  }: {
    choice: DeliveryChoice;
    holdExpiresAt: Date | undefined;
    customerId: string;
    now: Date;
  },
): Promise<StoredDelivery> {
  const before = currentDelivery(order);
  const status = holdExpiresAt ? 'HOLD' : 'BOOKED';
  await endDeliveries(tx, {
    orderId: order.id,
    statuses: holdExpiresAt ? ['HOLD'] : ['HOLD', 'BOOKED'],
    now,
  });
  const row = await tx.deliveries.create({
    data: {
      order_id: order.id,
      delivery_date: toDateColumn(date),
      shift,
      status,
      hold_expires_at: holdExpiresAt,
      created_at: now,
      updated_at: now,
    },
  });
  await recordAudit(tx, {
    actorUserId: customerId,
    action: holdExpiresAt ? 'DELIVERY_HELD' : 'DELIVERY_BOOKED',
    entityType: 'deliveries',
    entityId: row.id,
    changes: {
      status: [null, status],
      delivery_date: [before?.date ?? null, date],
      shift: [before?.shift ?? null, shift],
    },
  });
  return toStored(row);
}

async function readOrder(
  db: Prisma.TransactionClient,
  order: orders,
  rows: readonly payments[],
): Promise<OrderToDeliver> {
  const isDelivered = order.fulfillment_method === 'DELIVERY';
  const deliveries = await db.deliveries.findMany({
    where: { order_id: order.id, status: { not: 'CANCELLED' } },
  });
  return {
    id: order.id,
    code: order.order_code,
    customerId: order.customer_id,
    isOpen: isDelivered && order.status === 'READY_FOR_FULFILLMENT',
    point: isDelivered ? readPoint(order.delivery_address) : undefined,
    isPaidInFull: (await remainingOf(db, { order, payments: rows })) <= 0n,
    hasOpenQr: rows.some(
      (row) => row.payment_type === 'BALANCE' && row.status === 'PENDING',
    ),
    deliveries: deliveries.map(toStored),
  };
}

function toStored(row: deliveries): StoredDelivery {
  return {
    id: row.id,
    date: dayOf(row.delivery_date),
    shift: row.shift as DeliveryShift,
    status: row.status as DeliveryState,
    holdExpiresAt: row.hold_expires_at ?? undefined,
    isOnTrip: row.trip_id !== null,
    isCustomerFault: row.fault_party === 'CUSTOMER',
    isBackInStore: row.returned_at !== null,
  };
}

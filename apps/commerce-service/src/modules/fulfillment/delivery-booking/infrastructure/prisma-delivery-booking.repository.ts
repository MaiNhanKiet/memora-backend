import { Injectable } from '@nestjs/common';
import { DELIVERY_REASONS } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { toDateColumn } from '../../../shared/deliveries/delivery-days';
import { withdrawRequest } from '../../../shared/deliveries/delivery-requests';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import { endDeliveries } from '../../../shared/deliveries/settle-hold';
import { lockOrder } from '../../../shared/orders/lock-order';
import { Refusal } from '../../../shared/refusal';
import type { WorkSchedules } from '../../shared/domain/work-schedule';
import { readStops } from '../../shared/infrastructure/delivery-stops';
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
import { fitsIn, readOrder, toStored } from './order-to-deliver';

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
      const hasRoom = await fitsIn(tx, {
        stop: { orderId, shift, point: order.point },
        date,
        stopMinutes: rules.stopMinutes,
        shipperUserIds,
        roads,
      });
      if (hasRoom === undefined) return undefined;
      if (!hasRoom) throw new Refusal(DELIVERY_REASONS.DAY_FULL);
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
    statuses: holdExpiresAt
      ? ['PROPOSED', 'HOLD']
      : ['PROPOSED', 'HOLD', 'BOOKED'],
    now,
  });
  // The customer chose alone. A wish for today stands until the store decides.
  await withdrawRequest(tx, {
    orderId: order.id,
    requestType: 'SUPPORT',
    now,
    actorUserId: customerId,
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

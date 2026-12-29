import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DELIVERY_REQUEST_REASONS, type TripShift } from '@app/contracts';
import type {
  delivery_requests,
  orders,
  Prisma,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import type { ShortenedTrip } from '../../../shared/deliveries/close-gap';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import {
  confirmRequest,
  rejectRequest,
} from '../../../shared/deliveries/delivery-requests';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import {
  isBookedLater,
  sameDayDecision,
} from '../../../shared/deliveries/same-day';
import { endDeliveries } from '../../../shared/deliveries/settle-hold';
import { lockOrder } from '../../../shared/orders/lock-order';
import { Refusal } from '../../../shared/refusal';
import type { KnownRoads } from '../../../shared/roads/driving-times';
import type { V3Client } from '../../../shared/v3-client';
import { vietnamDate } from '../../../shared/vietnam-day';
import { readListed } from '../../delivery-requests/infrastructure/listed-requests';
import { refused } from '../../shared/application/fulfillment-input';
import { shiftsToCome } from '../../shared/domain/trip-times';
import {
  readAddress,
  readPoint,
  type BookedStop,
} from '../../shared/infrastructure/delivery-stops';
import { readUnpaid } from '../../shared/infrastructure/ready-orders';
import {
  askedOn,
  waitingOn,
} from '../../shared/infrastructure/same-day-requests';
import { readSchedules } from '../../shared/infrastructure/work-schedules';
import {
  readBooked,
  saveDayPlan,
} from '../../trip-planning/infrastructure/save-day-plan';
import {
  idsOf,
  readTrips,
  type Step,
  type TripRow,
} from '../../trip-planning/infrastructure/trip-rows';
import type {
  SameDayRepository,
  StoredToday,
} from '../application/same-day.repository';
import { planWith, todayOf } from '../domain/today-plan';

type Decide = SameDayRepository['decide'];

@Injectable()
export class PrismaSameDayRepository implements SameDayRepository {
  constructor(private readonly prisma: PrismaService) {}

  async read(
    date: string,
    shipperUserIds: readonly string[],
    now: Date,
  ): Promise<StoredToday> {
    const items = await readListed(this.prisma, waitingOn(date));
    const possible = await readPossible(
      this.prisma,
      items.map(({ view }) => view.orderId),
      date,
    );
    return {
      asked: items.map((item) => {
        const { point, view } = item;
        const { orderId, orderCode, orderAddress, request } = view;
        const isPossible = possible.has(orderId) && point && orderAddress;
        return {
          item,
          stop: isPossible
            ? {
                requestId: request.requestId,
                orderId,
                orderCode,
                address: readAddress(orderAddress).address,
                shift: 'AFTERNOON',
                point,
              }
            : undefined,
        };
      }),
      stops: await readBooked(this.prisma, date),
      onTrip: onTripToCome(
        await readDrafts(this.prisma, date),
        shiftsToCome(date, now),
      ),
      schedules: await readSchedules(this.prisma, shipperUserIds, date),
    };
  }

  decide(input: Parameters<Decide>[0]): ReturnType<Decide> {
    return this.prisma.$transaction(
      (tx) => decide(tx, input),
      DELIVERY_PLAN_TRANSACTION,
    );
  }
}

async function decide(
  tx: Prisma.TransactionClient,
  {
    approve,
    replyNote,
    sameDayCutoffTime,
    shipperUserIds,
    stopMinutes,
    roads,
    actorUserId,
    clock,
  }: Parameters<Decide>[0],
): ReturnType<Decide> {
  const today = vietnamDate(clock());
  const before = await tx.delivery_requests.findMany({
    where: waitingOn(today),
    select: { order_id: true },
    // The same order for everybody who locks several of them.
    orderBy: { order_id: 'asc' },
  });
  for (const { order_id } of before) await lockOrder(tx, order_id);
  await lockDeliveryPlan(tx);
  const now = clock();
  const { from, until } = sameDayDecision(today, sameDayCutoffTime);
  if (now < from) throw new Refusal(DELIVERY_REQUEST_REASONS.DECISION_EARLY);

  const requests = await tx.delivery_requests.findMany({
    where: waitingOn(today),
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  });
  const locked = new Set(before.map(({ order_id }) => order_id));
  if (requests.some(({ order_id }) => !locked.has(order_id))) return 'CHANGED';
  if (!requests.length) {
    await requireConfirmed(tx, today, approve);
    return {
      items: await readListed(tx, askedOn(today)),
      newIds: new Set<string>(),
      shortenedTrips: [],
    };
  }
  if (now >= until) throw new Refusal(DELIVERY_REQUEST_REASONS.DECISION_LATE);
  const wanted = new Set(approve);
  const approved = requests.filter(({ id }) => wanted.has(id));
  if (approved.length !== wanted.size) {
    throw new Refusal(DELIVERY_REQUEST_REASONS.CHANGED);
  }
  const declined = requests.filter(({ id }) => !wanted.has(id));
  if (declined.length && !replyNote) {
    throw refused(
      'replyNote',
      'cần có khi còn yêu cầu không được duyệt',
      DELIVERY_REQUEST_REASONS.DATA_INVALID,
    );
  }

  // Everything is known before the first change: what is returned is committed.
  const moved = approved.length
    ? await planMoved(tx, approved, {
        today,
        toCome: shiftsToCome(today, now),
        shipperUserIds,
        stopMinutes,
        roads,
      })
    : undefined;
  if (moved === 'CHANGED' || moved === 'NOT_FITTING') return moved;
  const step = { now, actorUserId };
  const shortenedTrips: ShortenedTrip[] = [];
  for (const { request, stop } of moved?.stops ?? []) {
    const shortenedTrip = await moveTo(tx, stop, step);
    if (shortenedTrip) shortenedTrips.push(shortenedTrip);
    await confirmRequest(tx, request, {
      deliveryId: stop.deliveryId,
      repliedBy: actorUserId,
      now,
    });
  }
  for (const request of declined) {
    await rejectRequest(tx, request, {
      replyNote: replyNote ?? '',
      repliedBy: actorUserId,
      now,
    });
  }
  const planned =
    moved && (await saveDayPlan(tx, { ...moved.dayPlan, ...step }));
  return {
    items: await readListed(tx, askedOn(today)),
    newIds: new Set(requests.map(({ id }) => id)),
    shortenedTrips,
    untold: planned?.untold,
  };
}

/** The afternoon with these requests: nobody who was booked for it loses the place. */
async function planMoved(
  tx: Prisma.TransactionClient,
  approved: readonly delivery_requests[],
  {
    today,
    toCome,
    shipperUserIds,
    stopMinutes,
    roads,
  }: {
    readonly today: string;
    readonly toCome: readonly TripShift[];
    readonly shipperUserIds: readonly string[];
    readonly stopMinutes: number;
    readonly roads: KnownRoads;
  },
) {
  const orderIds = approved.map(({ order_id }) => order_id);
  const possible = await readPossible(tx, orderIds, today);
  if (possible.size !== approved.length) return 'NOT_FITTING';
  const orders = await tx.orders.findMany({ where: { id: { in: orderIds } } });
  const stops = approved.map((request) => ({
    request,
    stop: toTodayStop(
      orders.find(({ id }) => id === request.order_id)!,
      today,
    ),
  }));
  const booked = await readBooked(tx, today);
  const all = [...booked, ...stops.map(({ stop }) => stop)];
  if (!roads.covers(all.map(({ point }) => point))) return 'CHANGED';

  const drafts = await readDrafts(tx, today);
  const schedules = await readSchedules(tx, shipperUserIds, today);
  const day = todayOf(booked, onTripToCome(drafts, toCome), {
    date: today,
    toCome,
    basis: { schedules, shipperUserIds, stopMinutes, roads },
  });
  const plan = planWith(
    day,
    stops.map(({ stop }) => stop),
  );
  if (!plan) return 'NOT_FITTING';
  return {
    stops,
    dayPlan: {
      date: today,
      plan: { routes: plan.routes, unplaced: day.leftOut },
      drafts,
      schedules,
      shipperUserIds,
      toCome,
    },
  };
}

function toTodayStop(order: orders, today: string): BookedStop {
  return {
    // Of the booking that will be made for it.
    deliveryId: randomUUID(),
    orderId: order.id,
    orderCode: order.order_code,
    address: readAddress(order.delivery_address).address,
    date: today,
    shift: 'AFTERNOON',
    point: readPoint(order.delivery_address),
  };
}

/** The later day of the order goes, the booking for today comes. */
async function moveTo(
  tx: Prisma.TransactionClient,
  { deliveryId, orderId, date, shift }: BookedStop,
  { now, actorUserId }: Step,
): Promise<ShortenedTrip | undefined> {
  const before = await tx.deliveries.findFirstOrThrow({
    where: { order_id: orderId, status: 'BOOKED' },
  });
  // One booking for an order (UNIQUE), so the earlier one goes first.
  const { shortenedTrip } = await endDeliveries(tx, {
    orderId,
    statuses: ['BOOKED'],
    now,
  });
  await tx.deliveries.create({
    data: {
      id: deliveryId,
      order_id: orderId,
      delivery_date: toDateColumn(date),
      shift,
      status: 'BOOKED',
      created_at: now,
      updated_at: now,
    },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'DELIVERY_BOOKED',
    entityType: 'deliveries',
    entityId: deliveryId,
    changes: {
      status: [null, 'BOOKED'],
      delivery_date: [dayOf(before.delivery_date), date],
      shift: [before.shift, shift],
    },
  });
  return shortenedTrip;
}

/** The same decision again. Another one comes too late. */
async function requireConfirmed(
  tx: Prisma.TransactionClient,
  today: string,
  approve: readonly string[],
): Promise<void> {
  const confirmed = await tx.delivery_requests.count({
    where: {
      ...askedOn(today),
      status: 'CONFIRMED',
      id: { in: [...approve] },
    },
  });
  if (confirmed !== approve.length) {
    throw new Refusal(DELIVERY_REQUEST_REASONS.CHANGED);
  }
}

/** The orders that can still come on `date`: paid, booked for a later day, and no trip of it is announced. */
async function readPossible(
  db: V3Client,
  orderIds: readonly string[],
  date: string,
): Promise<ReadonlySet<string>> {
  const orders = await db.orders.findMany({
    where: { id: { in: [...orderIds] }, status: 'READY_FOR_FULFILLMENT' },
  });
  const unpaid = await readUnpaid(db, orders);
  const bookings = await db.deliveries.findMany({
    where: { order_id: { in: [...orderIds] }, status: 'BOOKED' },
    include: { delivery_trips: { select: { status: true } } },
  });
  const isPossible = ({ id }: orders) => {
    const booking = bookings.find(({ order_id }) => order_id === id);
    return (
      booking !== undefined &&
      isBookedLater(
        {
          isPaid: !unpaid.has(id),
          booking: {
            date: dayOf(booking.delivery_date),
            isPublished: booking.delivery_trips?.status === 'PUBLISHED',
          },
        },
        date,
      )
    );
  };
  return new Set(orders.filter(isPossible).map(({ id }) => id));
}

function readDrafts(db: V3Client, date: string): Promise<TripRow[]> {
  return readTrips(db, { trip_date: toDateColumn(date), status: 'DRAFT' });
}

function onTripToCome(
  drafts: readonly TripRow[],
  toCome: readonly TripShift[],
): ReadonlySet<string> {
  return new Set(
    drafts
      .filter(({ shift }) => toCome.includes(shift))
      .flatMap(({ stops }) => idsOf(stops)),
  );
}

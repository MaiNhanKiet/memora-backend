import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import { TRIP_REASONS, type TripShift } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { momentOn } from '../../../shared/deliveries/delivery-days';
import { SESSIONS } from '../../../shared/deliveries/delivery-notices';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import { Refusal } from '../../../shared/refusal';
import type { RoadPoint } from '../../../shared/roads/road-point';
import {
  timeRoute,
  type Driving,
  type TimedRoute,
} from '../../shared/domain/plan-day';
import type { Arrival, ToldTime } from '../../shared/domain/told-times';
import {
  leavesAt,
  minutesLater,
  ROAD_MINUTES,
} from '../../shared/domain/trip-times';
import { worksIn } from '../../shared/domain/work-schedule';
import { readPoint } from '../../shared/infrastructure/delivery-stops';
import { requireReady } from '../../shared/infrastructure/ready-orders';
import { countWaiting } from '../../shared/infrastructure/same-day-requests';
import { takeTimesToTell } from '../../shared/infrastructure/told-times';
import { readSchedules } from '../../shared/infrastructure/work-schedules';
import type { TripDuty, TripRepository } from '../application/trip.repository';
import { readFreeShippers } from './free-shippers';
import { requireStops } from './require-stops';
import {
  cancelTrip,
  idsOf,
  putOn,
  readTrips,
  takeOff,
  type Step,
  type StopRow,
  type TripRow,
} from './trip-rows';

type Input<K extends keyof TripRepository> = Parameters<TripRepository[K]>[0];

@Injectable()
export class PrismaTripRepository implements TripRepository {
  constructor(private readonly prisma: PrismaService) {}

  async pointsWith(
    tripId: string,
    deliveryIds: readonly string[],
  ): Promise<(readonly RoadPoint[])[]> {
    // Of the trips that give stops away the whole way is asked for: it is known already.
    const trips = await readTrips(this.prisma, {
      status: 'DRAFT',
      OR: [
        { id: tripId },
        { deliveries: { some: { id: { in: [...deliveryIds] } } } },
      ],
    });
    const free = await this.prisma.deliveries.findMany({
      where: { id: { in: [...deliveryIds] }, status: 'BOOKED', trip_id: null },
      select: { orders: { select: { delivery_address: true } } },
    });
    const wanted = new Set(deliveryIds);
    const known = trips.map(({ stops }) => stops.map(({ point }) => point));
    const chosen = trips
      .flatMap(({ stops }) => stops)
      .filter(({ deliveryId }) => wanted.has(deliveryId))
      .map(({ point }) => point);
    return [
      ...known,
      [
        ...chosen,
        ...free.map(({ orders }) => readPoint(orders.delivery_address)),
      ],
    ];
  }

  setStops({
    tripId,
    deliveryIds,
    stopMinutes,
    roads,
    actorUserId,
    clock,
  }: Input<'setStops'>): Promise<boolean> {
    return this.change(tripId, async (tx, trip) => {
      const now = clock();
      requireDraft(trip, now);
      const stops = await requireStops(tx, trip, deliveryIds);
      const givers = await readTrips(tx, {
        id: { not: trip.id },
        deliveries: { some: { id: { in: [...deliveryIds] } } },
      });
      const moved = new Set(deliveryIds);
      const shortened = givers.map((giver) => ({
        giver,
        kept: giver.stops.filter(({ deliveryId }) => !moved.has(deliveryId)),
      }));
      const ways = [stops, ...shortened.map(({ kept }) => kept)];
      if (!ways.every((way) => roads.covers(way.map(({ point }) => point)))) {
        return false;
      }
      const { store, secondsBetween } = roads;
      const driving = { stopMinutes, store, secondsBetween };
      const route = timeRoute(stops, driving);
      requireTime(route, trip.shift);
      if (isSame(trip, route)) return true;

      const step = { now, actorUserId };
      // First all of them: no stop is on two trips, no number is there twice.
      await takeOff(tx, deliveryIds, now);
      for (const { giver, kept } of shortened) {
        if (kept.length) await rewrite(tx, giver, kept, driving, step);
        else await cancelTrip(tx, giver, step);
      }
      await rewrite(tx, trip, stops, driving, step);
      return true;
    });
  }

  publish({
    tripId,
    shipperUserIds,
    sameDayCutoffTime,
    actorUserId,
    clock,
  }: Input<'publish'>): Promise<
    { duty: TripDuty; told: ToldTime[] } | undefined
  > {
    return this.change(tripId, async (tx, trip) => {
      if (trip.status === 'PUBLISHED') return undefined;
      const now = clock();
      requireDraft(trip, now);
      if (!trip.stops.length) throw new Refusal(TRIP_REASONS.EMPTY);
      if (trip.shift === 'AFTERNOON') {
        await requireDecided(tx, trip.date, sameDayCutoffTime, now);
      }
      await requireShipper(tx, trip, shipperUserIds);
      const arrivals = await readyArrivals(tx, trip);
      await setStatus(tx, trip, 'PUBLISHED', { now, actorUserId });
      const told = await takeTimesToTell(tx, arrivals, actorUserId);
      return { duty: dutyOf(trip), told };
    });
  }

  reassign({
    tripId,
    shipperUserId,
    reason,
    actorUserId,
    clock,
  }: Input<'reassign'>): ReturnType<TripRepository['reassign']> {
    return this.change(tripId, async (tx, trip) => {
      requireOpen(trip);
      if (trip.shipperUserId === shipperUserId) return undefined;
      const [free] = await readFreeShippers(tx, trip, [shipperUserId]);
      if (!free) throw new Refusal(TRIP_REASONS.SHIPPER_NOT_FREE);
      await tx.delivery_trips.update({
        where: { id: trip.id },
        data: { shipper_user_id: shipperUserId, updated_at: clock() },
      });
      await recordAudit(tx, {
        actorUserId,
        action: 'DELIVERY_TRIP_REASSIGNED',
        entityType: 'delivery_trips',
        entityId: trip.id,
        changes: {
          shipper_user_id: [trip.shipperUserId, shipperUserId],
          reason,
        },
      });
      if (trip.status === 'DRAFT') return undefined;
      const before = dutyOf(trip);
      return { before, after: { ...before, shipperUserId } };
    });
  }

  cancel({
    tripId,
    reason,
    actorUserId,
    clock,
  }: Input<'cancel'>): Promise<TripDuty | undefined> {
    return this.change(tripId, async (tx, trip) => {
      if (trip.status === 'CANCELLED') return undefined;
      requireOpen(trip);
      await cancelTrip(tx, trip, { now: clock(), actorUserId }, reason);
      return trip.status === 'DRAFT' ? undefined : dutyOf(trip);
    });
  }

  close({ tripId, actorUserId, clock }: Input<'close'>): Promise<void> {
    return this.change(tripId, async (tx, trip) => {
      if (trip.status === 'CLOSED') return;
      if (trip.status !== 'IN_PROGRESS') {
        throw new Refusal(TRIP_REASONS.NOT_STARTED);
      }
      await requireParcelsHome(tx, tripId);
      const now = clock();
      await tx.delivery_trips.update({
        where: { id: tripId },
        data: {
          status: 'CLOSED',
          closed_at: now,
          closed_by_user_id: actorUserId,
          updated_at: now,
        },
      });
      await recordAudit(tx, {
        actorUserId,
        action: 'DELIVERY_TRIP_CLOSED',
        entityType: 'delivery_trips',
        entityId: tripId,
        changes: { status: [trip.status, 'CLOSED'] },
      });
    });
  }

  /** With the plan locked, so the trip is as it was read until the end. */
  private change<T>(
    tripId: string,
    work: (tx: Prisma.TransactionClient, trip: TripRow) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await lockDeliveryPlan(tx);
      const [trip] = await readTrips(tx, { id: tripId });
      if (!trip) throw new Refusal(TRIP_REASONS.NOT_FOUND);
      return work(tx, trip);
    }, DELIVERY_PLAN_TRANSACTION);
  }
}

function requireDraft({ status, date, shift }: TripRow, now: Date): void {
  if (status !== 'DRAFT') throw new Refusal(TRIP_REASONS.NOT_DRAFT);
  if (now >= leavesAt(date, shift)) throw new Refusal(TRIP_REASONS.SHIFT_LEFT);
}

/** A published trip takes nobody, so customers who asked for today get their answer first (FUL-15). */
async function requireDecided(
  tx: Prisma.TransactionClient,
  date: string,
  sameDayCutoffTime: string,
  now: Date,
): Promise<void> {
  const { TOO_EARLY } = TRIP_REASONS;
  if (now < momentOn(date, sameDayCutoffTime)) throw new Refusal(TOO_EARLY);
  if (!(await countWaiting(tx, date))) return;
  throw new Refusal(TOO_EARLY, [
    {
      code: TOO_EARLY,
      message: 'Còn yêu cầu giao trong ngày chưa được trả lời.',
    },
  ]);
}

/** It has not started. Its time to leave can be over: somebody else drives it then. */
function requireOpen({ status }: TripRow): void {
  if (status !== 'DRAFT' && status !== 'PUBLISHED') {
    throw new Refusal(TRIP_REASONS.NOT_CHANGEABLE);
  }
}

/** Each one is with its customer or back in the store. */
async function requireParcelsHome(
  tx: Prisma.TransactionClient,
  tripId: string,
): Promise<void> {
  const open = await tx.deliveries.findMany({
    where: { trip_id: tripId, status: { not: 'DELIVERED' }, returned_at: null },
    select: { status: true, orders: { select: { order_code: true } } },
    orderBy: { stop_no: 'asc' },
  });
  if (!open.length) return;
  const { PARCELS_OPEN: code } = TRIP_REASONS;
  throw new Refusal(
    code,
    open.map(({ status, orders: { order_code } }) => ({
      code,
      message:
        status === 'OUT_FOR_DELIVERY'
          ? `Đơn ${order_code} chưa có kết quả giao.`
          : `Nhẫn của đơn ${order_code} chưa về cửa hàng.`,
      field: order_code,
    })),
  );
}

function requireTime(route: TimedRoute<unknown>, shift: TripShift): void {
  const minutes = ROAD_MINUTES[shift];
  if (route.minutes <= minutes) return;
  const { TOO_LONG } = TRIP_REASONS;
  throw new Refusal(TOO_LONG, [
    {
      code: TOO_LONG,
      message: `Chuyến này cần ${route.minutes} phút, buổi ${SESSIONS[shift]} chỉ có ${minutes} phút.`,
    },
  ]);
}

async function requireShipper(
  tx: Prisma.TransactionClient,
  { shipperUserId, date, shift }: TripRow,
  activeIds: readonly string[],
): Promise<void> {
  const schedules = await readSchedules(tx, [shipperUserId], date);
  const isOn =
    activeIds.includes(shipperUserId) &&
    worksIn(schedules, shipperUserId, date, shift);
  if (!isOn) throw new Refusal(TRIP_REASONS.SHIPPER_OFF);
}

/** When the shipper comes to each order. An order cancelled meanwhile waits for the plan and finds it published. */
async function readyArrivals(
  tx: Prisma.TransactionClient,
  { stops }: TripRow,
): Promise<Arrival[]> {
  const rows = await tx.deliveries.findMany({
    where: { id: { in: idsOf(stops) } },
    include: { orders: true },
    orderBy: { stop_no: 'asc' },
  });
  await requireReady(
    tx,
    rows.map((row) => row.orders),
  );
  return rows.map((row) => ({
    deliveryId: row.id,
    orderId: row.order_id,
    orderCode: row.orders.order_code,
    customerId: row.orders.customer_id,
    arrivesAt: row.estimated_arrival_at!,
  }));
}

function isSame(
  { date, shift, stops }: TripRow,
  route: TimedRoute<StopRow>,
): boolean {
  const start = leavesAt(date, shift);
  return isDeepStrictEqual(
    stops.map(({ deliveryId, arrivesAt }) => [deliveryId, arrivesAt]),
    route.stops.map(({ stop, arrivesAfterMinutes }) => [
      stop.deliveryId,
      minutesLater(start, arrivesAfterMinutes),
    ]),
  );
}

/** The trip has these stops now, with new times. */
async function rewrite(
  tx: Prisma.TransactionClient,
  trip: TripRow,
  stops: readonly StopRow[],
  driving: Driving,
  { now, actorUserId }: Step,
): Promise<void> {
  await takeOff(tx, idsOf(trip.stops), now);
  await putOn(tx, trip, timeRoute(stops, driving), now);
  await tx.delivery_trips.update({
    where: { id: trip.id },
    data: { updated_at: now },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'DELIVERY_TRIP_STOPS_SET',
    entityType: 'delivery_trips',
    entityId: trip.id,
    changes: { deliveries: [idsOf(trip.stops), idsOf(stops)] },
  });
}

async function setStatus(
  tx: Prisma.TransactionClient,
  trip: TripRow,
  status: 'PUBLISHED',
  { now, actorUserId }: Step,
): Promise<void> {
  await tx.delivery_trips.update({
    where: { id: trip.id },
    data: { status, updated_at: now },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'DELIVERY_TRIP_PUBLISHED',
    entityType: 'delivery_trips',
    entityId: trip.id,
    changes: { status: [trip.status, status] },
  });
}

function dutyOf({ id, date, shift, shipperUserId }: TripRow): TripDuty {
  return { tripId: id, date, shift, shipperUserId };
}

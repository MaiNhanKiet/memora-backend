import { Injectable } from '@nestjs/common';
import { TRIP_REASONS, type TripShift } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import {
  addDays,
  toDateColumn,
} from '../../../shared/deliveries/delivery-days';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import { Refusal } from '../../../shared/refusal';
import type { RoadPoint } from '../../../shared/roads/road-point';
import type { V3Client } from '../../../shared/v3-client';
import { planStops } from '../../shared/domain/plan-stops';
import { shiftsToCome } from '../../shared/domain/trip-times';
import { freeShippers } from '../../shared/domain/work-schedule';
import {
  readStops,
  type BookedStop,
} from '../../shared/infrastructure/delivery-stops';
import { readSchedules } from '../../shared/infrastructure/work-schedules';
import type {
  DayPlanned,
  DayPlanRepository,
  UntoldBookings,
} from '../application/day-plan.repository';
import {
  leftOutCause,
  RECENT_DAYS,
  reuseDrafts,
  shareOut,
  type GivenRoute,
} from '../domain/day-trips';
import { tripCode, tripNoOf } from '../domain/trip-code';
import { isPlanned, recordPlan } from './day-plans';
import {
  cancelTrip,
  idsOf,
  putOn,
  readTrips,
  takeOff,
  type Step,
  type TripRow,
} from './trip-rows';
import { readUntold, takeUntold } from './untold-bookings';

type Plan = DayPlanRepository['plan'];

@Injectable()
export class PrismaDayPlanRepository implements DayPlanRepository {
  constructor(private readonly prisma: PrismaService) {}

  isDue(date: string, holdsSettledBy: Date, now: Date): Promise<boolean> {
    return isDue(this.prisma, date, holdsSettledBy, now);
  }

  async points(date: string): Promise<RoadPoint[]> {
    return (await readBooked(this.prisma, date)).map(({ point }) => point);
  }

  plan({
    date,
    shipperUserIds,
    stopMinutes,
    roads,
    actorUserId,
    holdsSettledBy,
    clock,
  }: Parameters<Plan>[0]): ReturnType<Plan> {
    return this.prisma.$transaction(async (tx) => {
      await lockDeliveryPlan(tx);
      const now = clock();
      // Another process can have done it while this one waited.
      const isSweep = actorUserId === undefined;
      if (isSweep && !(await isDue(tx, date, holdsSettledBy, now))) {
        return nothingFor(date);
      }
      const toCome = shiftsToCome(date, now);
      if (!toCome.length) throw new Refusal(TRIP_REASONS.SHIFT_LEFT);
      const stops = await readBooked(tx, date);
      const drafts = await readTrips(tx, {
        trip_date: toDateColumn(date),
        status: 'DRAFT',
      });
      if (!stops.length && !drafts.length) return nothingFor(date);
      if (!roads.covers(stops.map(({ point }) => point))) return undefined;

      const schedules = await readSchedules(tx, shipperUserIds, date);
      const { routes, unplaced } = planStops(
        date,
        stops,
        { schedules, shipperUserIds, stopMinutes, roads },
        toCome,
      );
      const freeIn = (shift: TripShift) =>
        freeShippers(schedules, shipperUserIds, date, shift);
      const given = shareOut(
        routes,
        { MORNING: freeIn('MORNING'), AFTERNOON: freeIn('AFTERNOON') },
        await recentTrips(tx, date, drafts),
      );
      const tripCodes = await replaceDrafts(tx, date, given, drafts, {
        now,
        actorUserId,
      });
      const leftOut = new Map(
        unplaced.map(({ deliveryId, shift }) => [
          deliveryId,
          leftOutCause(shift, toCome, (trip) => freeIn(trip).length > 0),
        ]),
      );
      await recordPlan(tx, { date, tripCodes, leftOut, actorUserId });
      return { leftOut, untold: await takeUntold(tx, date, unplaced) };
    }, DELIVERY_PLAN_TRANSACTION);
  }

  async takeUntold(
    lastDay: string,
    clock: () => Date,
  ): Promise<UntoldBookings[]> {
    // Most of the time there is nothing to tell, and nobody has to wait for that.
    if (!(await readUntold(this.prisma, lastDay, clock())).size) return [];
    return this.prisma.$transaction(async (tx) => {
      await lockDeliveryPlan(tx);
      const untold: UntoldBookings[] = [];
      for (const [date, bookings] of await readUntold(tx, lastDay, clock())) {
        untold.push(await takeUntold(tx, date, bookings));
      }
      return untold;
    }, DELIVERY_PLAN_TRANSACTION);
  }
}

function nothingFor(date: string): DayPlanned {
  return {
    leftOut: new Map(),
    untold: { date, deliveryIds: [], orderCodes: [] },
  };
}

async function isDue(
  db: V3Client,
  date: string,
  holdsSettledBy: Date,
  now: Date,
): Promise<boolean> {
  const has = async (status: 'HOLD' | 'BOOKED') =>
    (await db.deliveries.findFirst({
      where: { delivery_date: toDateColumn(date), status, trip_id: null },
      select: { id: true },
    })) !== null;
  if (!(await has('BOOKED')) || (await isPlanned(db, date))) return false;
  return now >= holdsSettledBy || !(await has('HOLD'));
}

/** Without the holds: money that comes later finds the day planned, and the Manager hears of it. */
function readBooked(db: V3Client, date: string): Promise<BookedStop[]> {
  return readStops(db, { from: date, to: date, statuses: ['BOOKED'] });
}

/** By shipper, up to the day itself. The DRAFT trips that are replaced do not count. */
async function recentTrips(
  tx: Prisma.TransactionClient,
  date: string,
  drafts: readonly TripRow[],
): Promise<Map<string, number>> {
  const counts = await tx.delivery_trips.groupBy({
    by: ['shipper_user_id'],
    where: {
      status: { not: 'CANCELLED' },
      trip_date: {
        gte: toDateColumn(addDays(date, 1 - RECENT_DAYS)),
        lte: toDateColumn(date),
      },
      id: { notIn: drafts.map(({ id }) => id) },
    },
    _count: true,
  });
  return new Map(counts.map((row) => [row.shipper_user_id, row._count]));
}

/** Answers with the codes of the trips of the plan. */
async function replaceDrafts(
  tx: Prisma.TransactionClient,
  date: string,
  routes: readonly GivenRoute<BookedStop>[],
  drafts: readonly TripRow[],
  step: Step,
): Promise<string[]> {
  const { trips, unused } = reuseDrafts(routes, drafts);
  // First all of them: a stop can move from one trip to another, and a shipper too.
  for (const draft of unused) await cancelTrip(tx, draft, step);
  await takeOff(
    tx,
    trips.flatMap(({ draft }) => (draft ? idsOf(draft.stops) : [])),
    step.now,
  );
  const codes: string[] = [];
  for (const { route, draft } of trips) {
    codes.push(await saveTrip(tx, date, route, draft, step));
  }
  return codes;
}

async function saveTrip(
  tx: Prisma.TransactionClient,
  date: string,
  route: GivenRoute<BookedStop>,
  draft: TripRow | undefined,
  { now, actorUserId }: Step,
): Promise<string> {
  const { shift, shipperUserId } = route;
  const { id, trip_code: code } = draft
    ? await tx.delivery_trips.update({
        where: { id: draft.id },
        data: { shipper_user_id: shipperUserId, updated_at: now },
      })
    : await tx.delivery_trips.create({
        data: {
          trip_code: await nextCode(tx, date, shift),
          trip_date: toDateColumn(date),
          shift,
          shipper_user_id: shipperUserId,
          status: 'DRAFT',
          created_at: now,
          updated_at: now,
        },
      });
  await putOn(tx, { id, date, shift }, route, now);
  await recordAudit(tx, {
    actorUserId,
    action: 'DELIVERY_TRIP_PLANNED',
    entityType: 'delivery_trips',
    entityId: id,
    changes: {
      status: [draft?.status ?? null, 'DRAFT'],
      shipper_user_id: [draft?.shipperUserId ?? null, shipperUserId],
      deliveries: [
        idsOf(draft?.stops ?? []),
        idsOf(route.stops.map(({ stop }) => stop)),
      ],
    },
  });
  return code;
}

/** Cancelled trips keep their number. */
async function nextCode(
  tx: Prisma.TransactionClient,
  date: string,
  shift: TripShift,
): Promise<string> {
  const trips = await tx.delivery_trips.findMany({
    where: { trip_date: toDateColumn(date), shift },
    select: { trip_code: true },
  });
  const last = Math.max(0, ...trips.map((trip) => tripNoOf(trip.trip_code)));
  return tripCode(date, shift, last + 1);
}

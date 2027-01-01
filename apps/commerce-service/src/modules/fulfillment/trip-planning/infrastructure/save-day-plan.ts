import type { TripShift } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import {
  addDays,
  toDateColumn,
} from '../../../shared/deliveries/delivery-days';
import type { V3Client } from '../../../shared/v3-client';
import type { DayPlan } from '../../shared/domain/plan-day';
import {
  freeShippers,
  type WorkSchedules,
} from '../../shared/domain/work-schedule';
import {
  readStops,
  type BookedStop,
} from '../../shared/infrastructure/delivery-stops';
import type { DayPlanned } from '../application/day-plan.repository';
import {
  leftOutCause,
  RECENT_DAYS,
  reuseDrafts,
  shareOut,
  type GivenRoute,
} from '../domain/day-trips';
import { tripCode, tripNoOf } from '../domain/trip-code';
import { recordPlan } from './day-plans';
import {
  cancelTrip,
  idsOf,
  putOn,
  takeOff,
  type Step,
  type TripRow,
} from './trip-rows';
import { takeUntold } from './untold-bookings';

/** Without the holds: money that comes later finds the day planned, and the Manager hears of it. */
export function readBooked(db: V3Client, date: string): Promise<BookedStop[]> {
  return readStops(db, { from: date, to: date, statuses: ['BOOKED'] });
}

/** The trips of `plan` take the place of the DRAFT ones of the day. The plan is locked. */
export async function saveDayPlan(
  tx: Prisma.TransactionClient,
  {
    date,
    plan: { routes, unplaced },
    drafts,
    schedules,
    shipperUserIds,
    toCome,
    now,
    actorUserId,
  }: Step & {
    readonly date: string;
    readonly plan: DayPlan<BookedStop>;
    /** All DRAFT trips of the day. */
    readonly drafts: readonly TripRow[];
    readonly schedules: WorkSchedules;
    readonly shipperUserIds: readonly string[];
    /** The shifts it was planned for. */
    readonly toCome: readonly TripShift[];
  },
): Promise<DayPlanned> {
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

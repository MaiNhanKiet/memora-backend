import { setImmediate as nextTurn } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import type { ErrorReason } from '@app/common';
import { SCHEDULE_REASONS } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import { dayMonthYear } from '../../../shared/experience-grpc/notice-text';
import { Refusal } from '../../../shared/refusal';
import type { RoadPoint } from '../../../shared/roads/road-point';
import type { V3Client } from '../../../shared/v3-client';
import { planStops, type PlanBasis } from '../../shared/domain/plan-stops';
import {
  applyChange,
  lostTrips,
  type ScheduleChange,
  type WorkSchedules,
} from '../../shared/domain/work-schedule';
import {
  readStops,
  type BookedStop,
} from '../../shared/infrastructure/delivery-stops';
import { readSchedules } from '../../shared/infrastructure/work-schedules';
import type {
  Shipper,
  ShipperScheduleRepository,
} from '../application/shipper-schedule.repository';

type Save = ShipperScheduleRepository['save'];

const ACTIONS: Readonly<Record<ScheduleChange['kind'], string>> = {
  WEEKLY: 'SHIPPER_WEEKLY_SCHEDULE_SET',
  SPECIAL_DAY: 'SHIPPER_SPECIAL_DAY_SET',
  NO_SPECIAL_DAY: 'SHIPPER_SPECIAL_DAY_REMOVED',
};

@Injectable()
export class PrismaShipperScheduleRepository implements ShipperScheduleRepository {
  constructor(private readonly prisma: PrismaService) {}

  async shippers(ids: readonly string[]): Promise<Shipper[]> {
    const users = await this.prisma.users.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, full_name: true },
      orderBy: [{ full_name: 'asc' }, { id: 'asc' }],
    });
    return users.map(({ id, full_name: fullName }) => ({ id, fullName }));
  }

  schedules(
    shipperUserIds: readonly string[],
    from: string,
  ): Promise<WorkSchedules> {
    return readSchedules(this.prisma, shipperUserIds, from);
  }

  async pointsAtRisk(
    change: ScheduleChange,
  ): Promise<(readonly RoadPoint[])[]> {
    const { shipperUserId } = change;
    const before = await readSchedules(
      this.prisma,
      [shipperUserId],
      firstDay(change),
    );
    const days = await daysAtRisk(this.prisma, before, change);
    return [...days.values()].map((stops) => stops.map(({ point }) => point));
  }

  save({
    change,
    shipperUserIds,
    stopMinutes,
    roads,
    actorUserId,
  }: Parameters<Save>[0]): ReturnType<Save> {
    return this.prisma.$transaction(async (tx) => {
      await lockDeliveryPlan(tx);
      const before = await readSchedules(tx, shipperUserIds, firstDay(change));
      const schedules = applyChange(before, change);
      const shifts = [before, schedules].map((item) => shiftsOf(item, change));
      if (isDeepStrictEqual(shifts[0], shifts[1])) return true;
      await requireNoTrip(tx, before, schedules, change);
      const days = await daysAtRisk(tx, before, change);
      for (const stops of days.values()) {
        if (!roads.covers(stops.map(({ point }) => point))) return false;
      }
      await requireRoom(days, {
        schedules,
        shipperUserIds,
        stopMinutes,
        roads,
      });
      await write(tx, change, actorUserId);
      await recordAudit(tx, {
        actorUserId,
        action: ACTIONS[change.kind],
        entityType: 'shipper_schedules',
        entityId: change.shipperUserId,
        changes: { from: firstDay(change), shifts },
      });
      return true;
    }, DELIVERY_PLAN_TRANSACTION);
  }
}

function firstDay(change: ScheduleChange): string {
  return change.kind === 'WEEKLY' ? change.effectiveFrom : change.date;
}

function lastDay(change: ScheduleChange): string | undefined {
  return change.kind === 'WEEKLY' ? undefined : change.date;
}

/** The days with bookings on which the shipper would make one trip less. */
async function daysAtRisk(
  db: V3Client,
  before: WorkSchedules,
  change: ScheduleChange,
): Promise<Map<string, BookedStop[]>> {
  const after = applyChange(before, change);
  const stops = await readStops(db, {
    from: firstDay(change),
    to: lastDay(change),
  });
  const days = new Map<string, BookedStop[]>();
  for (const stop of stops) {
    days.set(stop.date, [...(days.get(stop.date) ?? []), stop]);
  }
  for (const date of days.keys()) {
    if (!lostTrips(before, after, change.shipperUserId, date).length) {
      days.delete(date);
    }
  }
  return days;
}

async function requireNoTrip(
  tx: Prisma.TransactionClient,
  before: WorkSchedules,
  after: WorkSchedules,
  change: ScheduleChange,
): Promise<void> {
  const { shipperUserId } = change;
  const to = lastDay(change);
  const trips = await tx.delivery_trips.findMany({
    where: {
      shipper_user_id: shipperUserId,
      status: { not: 'CANCELLED' },
      trip_date: {
        gte: toDateColumn(firstDay(change)),
        lte: to === undefined ? undefined : toDateColumn(to),
      },
    },
    select: { trip_date: true, shift: true },
  });
  const isLost = trips.some(({ trip_date, shift }) =>
    lostTrips(before, after, shipperUserId, dayOf(trip_date)).some(
      (lost) => lost === shift,
    ),
  );
  if (isLost) throw new Refusal(SCHEDULE_REASONS.HAS_TRIP);
}

async function requireRoom(
  days: ReadonlyMap<string, readonly BookedStop[]>,
  basis: PlanBasis,
): Promise<void> {
  const broken: ErrorReason[] = [];
  for (const date of [...days.keys()].sort()) {
    const { unplaced } = planStops(date, days.get(date) ?? [], basis);
    if (unplaced.length) {
      const codes = unplaced.map(({ orderCode }) => orderCode).sort();
      broken.push({
        code: SCHEDULE_REASONS.BREAKS_BOOKINGS,
        message: `${dayMonthYear(date)}: ${codes.join(', ')}`,
        field: date,
      });
    }
    // Full days take a while to plan; other requests go in between.
    await nextTurn();
  }
  if (broken.length) {
    throw new Refusal(SCHEDULE_REASONS.BREAKS_BOOKINGS, broken);
  }
}

/** What the change replaces, or what it writes. */
function shiftsOf(
  { weekly, special }: WorkSchedules,
  change: ScheduleChange,
): string[] {
  const isOwn = (row: { shipperUserId: string }) =>
    row.shipperUserId === change.shipperUserId;
  if (change.kind === 'WEEKLY') {
    return weekly
      .filter((row) => isOwn(row) && row.effectiveFrom === change.effectiveFrom)
      .sort((a, b) => a.weekday - b.weekday)
      .map(({ shift }) => shift);
  }
  return special
    .filter((row) => isOwn(row) && row.date === change.date)
    .flatMap(({ shift, reason }) => [shift, reason]);
}

async function write(
  tx: Prisma.TransactionClient,
  change: ScheduleChange,
  actorUserId: string,
): Promise<void> {
  const owner = { shipper_user_id: change.shipperUserId };
  if (change.kind === 'WEEKLY') {
    const week = {
      ...owner,
      effective_from: toDateColumn(change.effectiveFrom),
    };
    await tx.shipper_schedules.deleteMany({ where: week });
    await tx.shipper_schedules.createMany({
      data: change.shifts.map((shift, index) => ({
        ...week,
        weekday: index + 1,
        shift,
        created_by_user_id: actorUserId,
      })),
    });
    return;
  }
  const day = { ...owner, work_date: toDateColumn(change.date) };
  await tx.shipper_schedules.deleteMany({ where: day });
  if (change.kind === 'SPECIAL_DAY') {
    const { shift, reason } = change;
    await tx.shipper_schedules.create({
      data: { ...day, shift, reason, created_by_user_id: actorUserId },
    });
  }
}

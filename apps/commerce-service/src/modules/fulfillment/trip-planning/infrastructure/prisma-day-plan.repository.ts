import { Injectable } from '@nestjs/common';
import { TRIP_REASONS } from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { toDateColumn } from '../../../shared/deliveries/delivery-days';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import { Refusal } from '../../../shared/refusal';
import type { RoadPoint } from '../../../shared/roads/road-point';
import type { V3Client } from '../../../shared/v3-client';
import { planStops } from '../../shared/domain/plan-stops';
import { shiftsToCome } from '../../shared/domain/trip-times';
import { readSchedules } from '../../shared/infrastructure/work-schedules';
import type {
  DayPlanned,
  DayPlanRepository,
  UntoldBookings,
} from '../application/day-plan.repository';
import { isPlanned } from './day-plans';
import { readBooked, saveDayPlan } from './save-day-plan';
import { readTrips } from './trip-rows';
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
      const plan = planStops(
        date,
        stops,
        { schedules, shipperUserIds, stopMinutes, roads },
        toCome,
      );
      return saveDayPlan(tx, {
        date,
        plan,
        drafts,
        schedules,
        shipperUserIds,
        toCome,
        now,
        actorUserId,
      });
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

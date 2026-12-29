import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { toDateColumn } from '../../../shared/deliveries/delivery-days';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import type { V3Client } from '../../../shared/v3-client';
import { vietnamDate } from '../../../shared/vietnam-day';
import type { LateTrip, LateTrips } from '../application/late-trips.port';
import { lateCause } from '../domain/late-trip';
import { readTrips } from './trip-rows';

/** Written once for a trip and a cause: the Manager has heard of it. */
const TOLD = { action: 'DELIVERY_TRIP_LATE', entityType: 'delivery_trips' };

@Injectable()
export class PrismaLateTrips implements LateTrips {
  constructor(private readonly prisma: PrismaService) {}

  async takeUntold(clock: () => Date): Promise<LateTrip[]> {
    // The plan is not locked every minute for nothing.
    if (!(await readUntold(this.prisma, clock())).length) return [];
    return this.prisma.$transaction(async (tx) => {
      await lockDeliveryPlan(tx);
      const untold = await readUntold(tx, clock());
      for (const { tripId, cause } of untold) {
        await recordAudit(tx, {
          ...TOLD,
          entityId: tripId,
          changes: { cause },
        });
      }
      return untold;
    }, DELIVERY_PLAN_TRANSACTION);
  }
}

async function readUntold(db: V3Client, now: Date): Promise<LateTrip[]> {
  const trips = await readTrips(db, {
    status: { in: ['DRAFT', 'PUBLISHED', 'IN_PROGRESS'] },
    trip_date: { lte: toDateColumn(vietnamDate(now)) },
  });
  const late = trips.flatMap((trip): LateTrip[] => {
    const cause = lateCause(trip, now);
    return cause ? [{ tripId: trip.id, date: trip.date, cause }] : [];
  });
  if (!late.length) return [];
  const rows = await db.audit_events.findMany({
    where: {
      action: TOLD.action,
      entity_type: TOLD.entityType,
      entity_id: { in: late.map(({ tripId }) => tripId) },
    },
    select: { entity_id: true, changes: true },
  });
  return late.filter(
    ({ tripId, cause }) =>
      !rows.some(
        (row) =>
          row.entity_id === tripId &&
          (row.changes as { cause: string }).cause === cause,
      ),
  );
}

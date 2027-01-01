import type { TripShift, TripState } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { dayOf } from '../../../shared/deliveries/delivery-days';
import type { RoadPoint } from '../../../shared/roads/road-point';
import type { V3Client } from '../../../shared/v3-client';
import type { TimedRoute } from '../../shared/domain/plan-day';
import { leavesAt, minutesLater } from '../../shared/domain/trip-times';
import { readPoint } from '../../shared/infrastructure/delivery-stops';

export interface StopRow {
  readonly deliveryId: string;
  readonly arrivesAt: Date | null;
  readonly point: RoadPoint;
}

export interface TripRow {
  readonly id: string;
  readonly code: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly shift: TripShift;
  readonly status: TripState;
  readonly shipperUserId: string;
  readonly stops: readonly StopRow[];
}

/** What a step is done with. Without an actor the system did it. */
export interface Step {
  readonly now: Date;
  readonly actorUserId: string | undefined;
}

/** With their stops in the order of driving, the oldest trip first. */
export async function readTrips(
  db: V3Client,
  where: Prisma.delivery_tripsWhereInput,
): Promise<TripRow[]> {
  const rows = await db.delivery_trips.findMany({
    where,
    include: {
      deliveries: {
        select: {
          id: true,
          estimated_arrival_at: true,
          orders: { select: { delivery_address: true } },
        },
        orderBy: { stop_no: 'asc' },
      },
    },
    orderBy: [{ created_at: 'asc' }, { trip_code: 'asc' }],
  });
  return rows.map((row) => ({
    id: row.id,
    code: row.trip_code,
    date: dayOf(row.trip_date),
    shift: row.shift as TripShift,
    status: row.status as TripState,
    shipperUserId: row.shipper_user_id,
    stops: row.deliveries.map((stop) => ({
      deliveryId: stop.id,
      arrivesAt: stop.estimated_arrival_at,
      point: readPoint(stop.orders.delivery_address),
    })),
  }));
}

export function idsOf(
  stops: readonly { readonly deliveryId: string }[],
): string[] {
  return stops.map(({ deliveryId }) => deliveryId);
}

/** They stay BOOKED and have no trip. */
export async function takeOff(
  tx: Prisma.TransactionClient,
  deliveryIds: readonly string[],
  now: Date,
): Promise<void> {
  await tx.deliveries.updateMany({
    where: { id: { in: [...deliveryIds] } },
    data: {
      trip_id: null,
      stop_no: null,
      estimated_arrival_at: null,
      updated_at: now,
    },
  });
}

/** The trip has no stops, and these are on no other one: a number is never there twice. */
export async function putOn(
  tx: Prisma.TransactionClient,
  trip: Pick<TripRow, 'id' | 'date' | 'shift'>,
  route: TimedRoute<{ readonly deliveryId: string }>,
  now: Date,
): Promise<void> {
  const start = leavesAt(trip.date, trip.shift);
  for (const [index, { stop, arrivesAfterMinutes }] of route.stops.entries()) {
    await tx.deliveries.update({
      where: { id: stop.deliveryId },
      data: {
        trip_id: trip.id,
        stop_no: index + 1,
        estimated_arrival_at: minutesLater(start, arrivesAfterMinutes),
        updated_at: now,
      },
    });
  }
}

/** Its stops wait for another trip. */
export async function cancelTrip(
  tx: Prisma.TransactionClient,
  { id, status, stops }: TripRow,
  { now, actorUserId }: Step,
  reason?: string,
): Promise<void> {
  await takeOff(tx, idsOf(stops), now);
  await tx.delivery_trips.update({
    where: { id },
    data: { status: 'CANCELLED', updated_at: now },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'DELIVERY_TRIP_CANCELLED',
    entityType: 'delivery_trips',
    entityId: id,
    changes: {
      status: [status, 'CANCELLED'],
      deliveries: [idsOf(stops), []],
      ...(reason !== undefined && { reason }),
    },
  });
}

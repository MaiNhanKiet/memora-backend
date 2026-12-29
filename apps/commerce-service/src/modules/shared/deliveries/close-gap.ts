import type { TripShift } from '@app/contracts';
import type { Prisma } from '../../../../generated/prisma/client';
import { recordAudit } from '../audit-trail/record-audit';
import { dayOf } from './delivery-days';

/** A trip that lost a stop. */
export interface ShortenedTrip {
  readonly tripId: string;
  /** The one that is gone. */
  readonly deliveryId: string;
  /** `YYYY-MM-DD` */
  readonly tripDate: string;
  readonly shift: TripShift;
  readonly shipperUserId: string;
  /** The shipper knows it already. */
  readonly isPublished: boolean;
}

/**
 * `deliveryId` has just left the trip. The stops after it move up, their times stay. Nobody drives a trip
 * without stops: it is cancelled. The plan is locked.
 */
export async function closeGap(
  tx: Prisma.TransactionClient,
  {
    tripId,
    stopNo,
    deliveryId,
    now,
  }: {
    readonly tripId: string;
    readonly stopNo: number;
    readonly deliveryId: string;
    readonly now: Date;
  },
): Promise<ShortenedTrip> {
  const trip = await tx.delivery_trips.findUniqueOrThrow({
    where: { id: tripId },
    include: {
      deliveries: {
        select: { id: true, stop_no: true },
        orderBy: { stop_no: 'asc' },
      },
    },
  });
  const { deliveries: stops, status } = trip;
  // The next one first, so no two of them ever have the same number.
  for (const { id, stop_no } of stops) {
    if (stop_no === null || stop_no < stopNo) continue;
    await tx.deliveries.update({
      where: { id },
      data: { stop_no: stop_no - 1, updated_at: now },
    });
  }
  const isEmpty = stops.length === 0;
  await tx.delivery_trips.update({
    where: { id: tripId },
    data: { status: isEmpty ? 'CANCELLED' : status, updated_at: now },
  });
  await recordAudit(tx, {
    action: isEmpty ? 'DELIVERY_TRIP_CANCELLED' : 'DELIVERY_TRIP_SHORTENED',
    entityType: 'delivery_trips',
    entityId: tripId,
    changes: {
      delivery_id: [deliveryId, null],
      stops: [stops.length + 1, stops.length],
      ...(isEmpty && { status: [status, 'CANCELLED'] }),
    },
  });
  return {
    tripId,
    deliveryId,
    tripDate: dayOf(trip.trip_date),
    shift: trip.shift as TripShift,
    shipperUserId: trip.shipper_user_id,
    isPublished: status !== 'DRAFT',
  };
}

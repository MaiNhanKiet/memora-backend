import type { DeliveryShift, DeliveryState } from '@app/contracts';
import type { deliveries, Prisma } from '../../../../generated/prisma/client';
import { recordAudit } from '../audit-trail/record-audit';
import { closeGap, type ShortenedTrip } from './close-gap';
import { cutoffOf, dayOf } from './delivery-days';
import { settleHeldRequest } from './delivery-requests';
import { lockDeliveryPlan } from './lock-delivery-plan';

export interface BookedDay {
  readonly deliveryId: string;
  /** `YYYY-MM-DD` */
  readonly deliveryDate: string;
  readonly shift: DeliveryShift;
  /** The earlier booking was on it. */
  readonly shortenedTrip?: ShortenedTrip;
}

export interface EndedDeliveries {
  readonly count: number;
  /** The booking was on it. */
  readonly shortenedTrip?: ShortenedTrip;
}

/**
 * The order is paid in full: its hold becomes the booking, and an earlier booking ends. The order is
 * locked. Nothing without a hold, and nothing when the money came too late for its day: the hold ends then
 * and the customer picks a day again.
 *
 * A hold keeps its place as long as its row is HOLD, so money that comes a little late still counts,
 * until the trips of the day are planned.
 */
export async function confirmHold(
  tx: Prisma.TransactionClient,
  {
    orderId,
    paidAt,
    cutoffTime,
    now,
  }: {
    readonly orderId: string;
    readonly paidAt: Date;
    readonly cutoffTime: string;
    readonly now: Date;
  },
): Promise<BookedDay | undefined> {
  const hold = await tx.deliveries.findFirst({
    where: { order_id: orderId, status: 'HOLD' },
  });
  if (!hold?.hold_expires_at) return undefined;
  const deliveryDate = dayOf(hold.delivery_date);
  const isInTime =
    now < cutoffOf(deliveryDate, cutoffTime) || paidAt <= hold.hold_expires_at;
  if (!isInTime) {
    await endDeliveries(tx, { orderId, statuses: ['HOLD'], now });
    await settleHeldRequest(tx, {
      orderId,
      deliveryId: hold.id,
      isBooked: false,
      now,
    });
    return undefined;
  }
  // One booking for an order (UNIQUE), so the earlier one goes first.
  const { shortenedTrip } = await endDeliveries(tx, {
    orderId,
    statuses: ['BOOKED'],
    now,
  });
  await tx.deliveries.update({
    where: { id: hold.id },
    data: { status: 'BOOKED', updated_at: now },
  });
  await recordAudit(tx, {
    action: 'DELIVERY_BOOKED',
    entityType: 'deliveries',
    entityId: hold.id,
    changes: {
      status: ['HOLD', 'BOOKED'],
      delivery_date: [null, deliveryDate],
      shift: [null, hold.shift],
    },
  });
  await settleHeldRequest(tx, {
    orderId,
    deliveryId: hold.id,
    isBooked: true,
    now,
  });
  return {
    deliveryId: hold.id,
    deliveryDate,
    shift: hold.shift as DeliveryShift,
    shortenedTrip,
  };
}

/**
 * A booking can be on a trip, so nobody changes it without the plan. The order is locked. Null: it has no
 * booking, and the plan is not locked then.
 */
export async function lockBooking(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<deliveries | null> {
  const where = { order_id: orderId, status: 'BOOKED' };
  if (!(await tx.deliveries.findFirst({ where, select: { id: true } }))) {
    return null;
  }
  await lockDeliveryPlan(tx);
  // Its trip can have left while this waited.
  return tx.deliveries.findFirst({ where });
}

/**
 * Gives the places of an order back. The order is locked; with a booking the plan is locked too. Tell the
 * shipper of `shortenedTrip` after the commit.
 */
export async function endDeliveries(
  tx: Prisma.TransactionClient,
  {
    orderId,
    statuses,
    now,
  }: {
    readonly orderId: string;
    readonly statuses: readonly Extract<
      DeliveryState,
      'PROPOSED' | 'HOLD' | 'BOOKED'
    >[];
    readonly now: Date;
  },
): Promise<EndedDeliveries> {
  const booking = statuses.includes('BOOKED')
    ? await lockBooking(tx, orderId)
    : null;
  const { count } = await tx.deliveries.updateMany({
    where: { order_id: orderId, status: { in: [...statuses] } },
    data: {
      status: 'CANCELLED',
      trip_id: null,
      stop_no: null,
      estimated_arrival_at: null,
      updated_at: now,
    },
  });
  if (!booking?.trip_id || booking.stop_no === null) return { count };
  const shortenedTrip = await closeGap(tx, {
    tripId: booking.trip_id,
    stopNo: booking.stop_no,
    deliveryId: booking.id,
    now,
  });
  return { count, shortenedTrip };
}

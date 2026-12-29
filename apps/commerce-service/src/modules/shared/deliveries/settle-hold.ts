import type { DeliveryShift, DeliveryState } from '@app/contracts';
import type { Prisma } from '../../../../generated/prisma/client';
import { recordAudit } from '../audit-trail/record-audit';
import { cutoffOf, dayOf } from './delivery-days';

export interface BookedDay {
  readonly deliveryId: string;
  /** `YYYY-MM-DD` */
  readonly deliveryDate: string;
  readonly shift: DeliveryShift;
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
    return undefined;
  }
  // One booking for an order (UNIQUE), so the earlier one goes first.
  await endDeliveries(tx, { orderId, statuses: ['BOOKED'], now });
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
  return {
    deliveryId: hold.id,
    deliveryDate,
    shift: hold.shift as DeliveryShift,
  };
}

/** Gives the places of an order back, also on a trip. The order is locked. How many there were. */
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
): Promise<number> {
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
  return count;
}

import type { Prisma } from '../../../../../../generated/prisma/client';

/** Statuses of a parcel that already left the Store release workflow. */
export const RELEASED_DELIVERY_STATUSES: readonly string[] = [
  'READY_FOR_PICKUP',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
];
/** Statuses of an open sale delivery attempt (waiting for its trip, or already released). */
export const OPEN_DELIVERY_STATUSES: readonly string[] = [
  'CREATED',
  'ASSIGNED',
  ...RELEASED_DELIVERY_STATUSES,
];

export interface OpenDeliveryAttempt {
  readonly id: string;
  readonly status: string;
  readonly handover_session_id: string | null;
}

/**
 * The order's open sale delivery attempt, if any: none yet while the booking waits for payment or
 * for the Store to create the delivery.
 */
export function findOpenDeliveryAttempt(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<OpenDeliveryAttempt | null> {
  return tx.deliveries.findFirst({
    where: {
      order_id: orderId,
      claim_id: null,
      status: { in: [...OPEN_DELIVERY_STATUSES] },
    },
    orderBy: { attempt_no: 'desc' },
    select: { id: true, status: true, handover_session_id: true },
  });
}

export interface RemoveDeliveryBooking {
  readonly appointmentId: string;
  readonly delivery: OpenDeliveryAttempt | null;
  /** Final status of the booking: CANCELLED_BY_STORE (B5) or CANCELLED_BY_CUSTOMER (04b). */
  readonly appointmentStatus: string;
  readonly now: Date;
}

export type DeliveryBookingRemoval =
  | { readonly removed: true; readonly tripId?: string }
  /** The parcel left the Store release workflow or its trip is published or started. */
  | { readonly removed: false; readonly reason: 'TRIP_RELEASED' };

/**
 * B5 / 04b: removes a valid home-delivery booking whose trip is not released yet, inside the
 * caller's transaction that already holds the order lock. An existing attempt leaves its DRAFT trip
 * (the trip revision increases and its pending D-1 notice is closed), returns to CREATED without a
 * date and waits for a new booking: no new attempt, nothing counted, no fee. The booking gets
 * `appointmentStatus` and its handover QR (and the delivery's) is revoked. Writes nothing and
 * returns TRIP_RELEASED when the parcel or its trip is already released. The caller records its
 * own audit event, invitation and 30-day clock transition.
 */
export async function removeDeliveryBooking(
  tx: Prisma.TransactionClient,
  input: RemoveDeliveryBooking,
): Promise<DeliveryBookingRemoval> {
  const { appointmentId, delivery, now } = input;
  if (delivery && RELEASED_DELIVERY_STATUSES.includes(delivery.status))
    return { removed: false, reason: 'TRIP_RELEASED' };
  const stop =
    delivery &&
    (await tx.delivery_trip_stops.findFirst({
      where: { delivery_id: delivery.id, removed_at: null },
      select: { id: true, trip_id: true },
    }));
  if (stop) {
    const [trip] = await tx.$queryRaw<{ status: string }[]>`
      SELECT status FROM fulfillment.delivery_trips WHERE id = ${stop.trip_id}::uuid FOR UPDATE
    `;
    // A cancelled trip already removed its stops; anything but DRAFT is released.
    if (trip?.status !== 'DRAFT')
      return { removed: false, reason: 'TRIP_RELEASED' };
    await tx.delivery_trip_stops.update({
      where: { id: stop.id },
      data: { removed_at: now },
    });
    // The manifest changed: a stale draft edit or publish must reload it.
    await tx.delivery_trips.update({
      where: { id: stop.trip_id },
      data: { revision: { increment: 1 }, updated_at: now },
    });
    await tx.fulfillment_events.updateMany({
      where: {
        processed_at: null,
        dedupe_key: {
          startsWith: `DELIVERY_REMINDER_D1:${stop.trip_id}:${appointmentId}:`,
        },
      },
      data: { processed_at: now },
    });
  }

  await tx.appointments.update({
    where: { id: appointmentId },
    data: { status: input.appointmentStatus },
  });
  // Revoke the handover QR of the booking and of the delivery.
  await tx.handover_sessions.updateMany({
    where: {
      OR: [
        { appointment_id: appointmentId },
        ...(delivery?.handover_session_id
          ? [{ id: delivery.handover_session_id }]
          : []),
      ],
      status: { in: ['CREATED', 'VERIFIED'] },
    },
    data: { status: 'CANCELLED' },
  });
  // Same attempt, back to waiting for a date: no new attempt, nothing counted.
  if (delivery)
    await tx.deliveries.update({
      where: { id: delivery.id },
      data: {
        status: 'CREATED',
        assigned_delivery_staff_id: null,
        assigned_by_user_id: null,
        assigned_at: null,
        handover_session_id: null,
        scheduled_date: null,
        delivery_window_start: null,
        delivery_window_end: null,
        updated_at: now,
      },
    });
  return { removed: true, ...(stop && { tripId: stop.trip_id }) };
}

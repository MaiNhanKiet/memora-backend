import { Injectable } from '@nestjs/common';
import type { ErrorReason } from '@app/common';
import {
  SHIPPER_TRIP_REASONS,
  TRIP_REASONS,
  type TripShift,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { dayOf } from '../../../shared/deliveries/delivery-days';
import { withdrawRequest } from '../../../shared/deliveries/delivery-requests';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import { lockOrder } from '../../../shared/orders/lock-order';
import { Refusal } from '../../../shared/refusal';
import type { V3Client } from '../../../shared/v3-client';
import { vietnamDate } from '../../../shared/vietnam-day';
import { delayMs } from '../../shared/domain/told-times';
import { leavesAt, minutesLater } from '../../shared/domain/trip-times';
import {
  readDeliveryRecords,
  RECORDS,
} from '../../shared/infrastructure/delivery-records';
import { requireReady } from '../../shared/infrastructure/ready-orders';
import { SOON } from '../../shared/infrastructure/told-times';
import type { OwnTripRepository } from '../application/own-trip.repository';
import { VISIBLE_STATES } from '../domain/own-trip';
import {
  arrivalOf,
  isOnTheWay,
  moveArrivals,
  orderOf,
  requireOwnStop,
} from './own-stops';

type Input<K extends keyof OwnTripRepository> = Parameters<
  OwnTripRepository[K]
>[0];
type TripRow = Prisma.delivery_tripsGetPayload<{ include: typeof WITH_STOPS }>;

const WITH_STOPS = {
  deliveries: { include: { orders: true }, orderBy: { stop_no: 'asc' } },
} as const satisfies Prisma.delivery_tripsInclude;

@Injectable()
export class PrismaOwnTripRepository implements OwnTripRepository {
  constructor(private readonly prisma: PrismaService) {}

  start({
    tripId,
    shipperUserId,
    orderIds,
    clock,
  }: Input<'start'>): ReturnType<OwnTripRepository['start']> {
    return this.prisma.$transaction(async (tx) => {
      const known = await requireOwnTrip(tx, tripId, shipperUserId);
      requireParcels(known, orderIds);
      // Always in the same order, so two trips never wait for each other.
      for (const orderId of [...orderIds].sort()) await lockOrder(tx, orderId);
      await lockDeliveryPlan(tx);
      const trip = await requireOwnTrip(tx, tripId, shipperUserId);
      requireParcels(trip, orderIds);
      if (trip.status === 'IN_PROGRESS') return undefined;
      if (trip.status === 'CLOSED') {
        throw new Refusal(SHIPPER_TRIP_REASONS.STARTED);
      }
      const now = clock();
      const date = dayOf(trip.trip_date);
      if (date !== vietnamDate(now)) {
        throw new Refusal(SHIPPER_TRIP_REASONS.NOT_TODAY);
      }
      await requireNoOtherTrip(tx, shipperUserId);
      const { deliveries: stops } = trip;
      await requireReady(
        tx,
        stops.map((stop) => stop.orders),
      );
      await tx.delivery_trips.update({
        where: { id: tripId },
        data: { status: 'IN_PROGRESS', started_at: now, updated_at: now },
      });
      await tx.deliveries.updateMany({
        where: { trip_id: tripId },
        data: { status: 'OUT_FOR_DELIVERY', updated_at: now },
      });
      // Nobody can bring them on another day now.
      for (const { order_id: orderId } of stops) {
        await withdrawRequest(tx, { orderId, now });
      }
      await recordAudit(tx, {
        actorUserId: shipperUserId,
        action: 'DELIVERY_TRIP_STARTED',
        entityType: 'delivery_trips',
        entityId: tripId,
        changes: {
          status: [trip.status, 'IN_PROGRESS'],
          parcels: stops.map(({ orders: order }) => order.order_code),
        },
      });
      const late = delayMs(now, leavesAt(date, trip.shift as TripShift));
      const told = late
        ? await moveArrivals(tx, stops, late, {
            now,
            actorUserId: shipperUserId,
          })
        : [];
      return { left: stops.map((stop) => arrivalOf(stop)), told };
    }, DELIVERY_PLAN_TRANSACTION);
  }

  reportIssue({
    deliveryId,
    shipperUserId,
    note,
  }: Input<'reportIssue'>): ReturnType<OwnTripRepository['reportIssue']> {
    return this.prisma.$transaction(async (tx) => {
      await lockDeliveryPlan(tx);
      const { stop, trip } = await requireOwnStop(
        tx,
        deliveryId,
        shipperUserId,
      );
      if (trip.status !== 'PUBLISHED') {
        throw new Refusal(SHIPPER_TRIP_REASONS.STARTED);
      }
      const records = await readDeliveryRecords(tx, [deliveryId]);
      const last = records.get(deliveryId)?.parcelIssue;
      const isNew = last?.tripId !== trip.id || last.note !== note;
      if (isNew) {
        await recordAudit(tx, {
          actorUserId: shipperUserId,
          action: RECORDS.PARCEL_ISSUE,
          entityType: 'deliveries',
          entityId: deliveryId,
          changes: { trip_id: trip.id, note },
        });
      }
      return {
        tripId: trip.id,
        tripDate: dayOf(trip.trip_date),
        order: orderOf(stop),
        isNew,
      };
    }, DELIVERY_PLAN_TRANSACTION);
  }

  announce({
    deliveryId,
    shipperUserId,
    minutes,
    clock,
  }: Input<'announce'>): ReturnType<OwnTripRepository['announce']> {
    return this.prisma.$transaction(async (tx) => {
      await lockDeliveryPlan(tx);
      const own = await requireOwnStop(tx, deliveryId, shipperUserId);
      const { stop, trip } = own;
      const isTold = await tx.audit_events.findFirst({
        where: {
          action: SOON.action,
          entity_type: SOON.entityType,
          entity_id: deliveryId,
        },
        select: { id: true },
      });
      if (isTold) return { tripId: trip.id };
      if (!isOnTheWay(own)) {
        throw new Refusal(SHIPPER_TRIP_REASONS.NOT_ON_THE_WAY);
      }
      const now = clock();
      const soon = arrivalOf(stop, minutesLater(now, minutes));
      await tx.deliveries.update({
        where: { id: deliveryId },
        data: { estimated_arrival_at: soon.arrivesAt, updated_at: now },
      });
      await recordAudit(tx, {
        ...SOON,
        actorUserId: shipperUserId,
        entityId: deliveryId,
        changes: {
          estimated_arrival_at: [
            arrivalOf(stop).arrivesAt.toISOString(),
            soon.arrivesAt.toISOString(),
          ],
        },
      });
      return { tripId: trip.id, soon };
    }, DELIVERY_PLAN_TRANSACTION);
  }
}

async function requireOwnTrip(
  db: V3Client,
  tripId: string,
  shipperUserId: string,
): Promise<TripRow> {
  const trip = await db.delivery_trips.findFirst({
    where: {
      id: tripId,
      shipper_user_id: shipperUserId,
      status: { in: VISIBLE_STATES },
    },
    include: WITH_STOPS,
  });
  if (!trip) throw new Refusal(TRIP_REASONS.NOT_FOUND);
  return trip;
}

/** Nothing leaves without a parcel, and nothing that is not of the trip. */
function requireParcels(
  { deliveries: stops }: TripRow,
  orderIds: readonly string[],
): void {
  const { PARCELS_DIFFER: code } = SHIPPER_TRIP_REASONS;
  const problems: ErrorReason[] = [
    ...stops
      .filter(({ order_id }) => !orderIds.includes(order_id))
      .map(({ orders: { order_code } }) => ({
        code,
        message: `Bạn chưa xác nhận đã nhận đơn ${order_code}.`,
        field: order_code,
      })),
    ...orderIds
      .filter((id) => !stops.some(({ order_id }) => order_id === id))
      .map((id) => ({
        code,
        message: 'Có một đơn không thuộc chuyến này.',
        field: id,
      })),
  ];
  if (problems.length) throw new Refusal(code, problems);
}

async function requireNoOtherTrip(
  tx: Prisma.TransactionClient,
  shipperUserId: string,
): Promise<void> {
  const other = await tx.delivery_trips.findFirst({
    where: { shipper_user_id: shipperUserId, status: 'IN_PROGRESS' },
    select: { id: true },
  });
  if (other) throw new Refusal(SHIPPER_TRIP_REASONS.STILL_OPEN);
}

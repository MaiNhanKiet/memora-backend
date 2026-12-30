import { Injectable } from '@nestjs/common';
import type {
  DeliveryState,
  ShipperTripScope,
  TripShift,
  TripState,
} from '@app/contracts';
import type { delivery_trips } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  addDays,
  dayOf,
  momentOn,
  toDateColumn,
} from '../../../shared/deliveries/delivery-days';
import { vietnamDate } from '../../../shared/vietnam-day';
import { isLost, parcelIssueOf } from '../../shared/domain/delivery-record';
import { readDeliveryRecords } from '../../shared/infrastructure/delivery-records';
import {
  readAddress,
  readPoint,
} from '../../shared/infrastructure/delivery-stops';
import type { OwnTripReader } from '../application/own-trip.reader';
import {
  VISIBLE_STATES,
  type OwnTrip,
  type OwnTripWithStops,
} from '../domain/own-trip';

const HISTORY_DAYS = 30;

@Injectable()
export class PrismaOwnTripReader implements OwnTripReader {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    shipperUserId: string,
    scope: ShipperTripScope,
    now: Date,
  ): Promise<OwnTrip[]> {
    const today = vietnamDate(now);
    const isHistory = scope === 'HISTORY';
    const since = momentOn(addDays(today, -HISTORY_DAYS), '00:00');
    const rows = await this.prisma.delivery_trips.findMany({
      where: {
        shipper_user_id: shipperUserId,
        ...(isHistory
          ? { status: 'CLOSED', closed_at: { gte: since } }
          : {
              OR: [
                { status: 'IN_PROGRESS' },
                {
                  status: 'PUBLISHED',
                  trip_date: { gte: toDateColumn(today) },
                },
              ],
            }),
      },
      include: { deliveries: { select: { status: true } } },
      // MORNING is the later word: the next trip is the first one, or the last one that was closed.
      orderBy: isHistory
        ? [{ closed_at: 'desc' }]
        : [{ trip_date: 'asc' }, { shift: 'desc' }],
    });
    return rows.map(({ deliveries, ...trip }) => ({
      ...toOwn(trip),
      stops: deliveries.map(({ status }) => ({
        status: status as DeliveryState,
      })),
    }));
  }

  async trip(
    tripId: string,
    shipperUserId: string,
  ): Promise<OwnTripWithStops | undefined> {
    const row = await this.prisma.delivery_trips.findFirst({
      where: {
        id: tripId,
        shipper_user_id: shipperUserId,
        status: { in: VISIBLE_STATES },
      },
      include: {
        deliveries: {
          include: {
            orders: { include: { _count: { select: { ring_items: true } } } },
          },
          orderBy: { stop_no: 'asc' },
        },
      },
    });
    if (!row) return undefined;
    const { deliveries, ...trip } = row;
    const records = await readDeliveryRecords(
      this.prisma,
      deliveries.map(({ id }) => id),
    );
    return {
      ...toOwn(trip),
      stops: deliveries.map(({ orders: order, ...stop }) => {
        const record = records.get(stop.id);
        return {
          stopNo: stop.stop_no ?? 0,
          deliveryId: stop.id,
          orderId: order.id,
          orderCode: order.order_code,
          recipientName: order.recipient_name,
          recipientPhone: order.recipient_phone ?? undefined,
          ...readAddress(order.delivery_address),
          point: readPoint(order.delivery_address),
          arrivesAt: stop.estimated_arrival_at ?? undefined,
          ringCount: order._count.ring_items,
          status: stop.status as DeliveryState,
          deliveredAt: stop.delivered_at ?? undefined,
          failureReason: stop.failure_reason ?? undefined,
          returnedAt: stop.returned_at ?? undefined,
          isLost: isLost(record),
          ...parcelIssueOf(record, tripId),
          arrivingToldAt: record?.arrivingToldAt,
        };
      }),
    };
  }
}

function toOwn(row: delivery_trips): Omit<OwnTrip, 'stops'> {
  return {
    id: row.id,
    code: row.trip_code,
    date: dayOf(row.trip_date),
    shift: row.shift as TripShift,
    status: row.status as TripState,
    startedAt: row.started_at ?? undefined,
    closedAt: row.closed_at ?? undefined,
  };
}

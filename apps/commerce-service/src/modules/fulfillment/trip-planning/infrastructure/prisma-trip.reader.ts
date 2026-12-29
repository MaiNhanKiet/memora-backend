import { Injectable } from '@nestjs/common';
import type {
  DeliveryShift,
  DeliveryState,
  TripCandidate,
  TripShift,
  TripState,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import {
  readAddress,
  readPoint,
} from '../../shared/infrastructure/delivery-stops';
import { readShippers } from '../../shared/infrastructure/shippers';
import type { TripReader } from '../application/trip.reader';
import type {
  StoredDay,
  StoredTrip,
  TripWithStops,
} from '../domain/stored-trip';
import { lastLeftOut } from './day-plans';
import { readFreeShippers } from './free-shippers';
import { readUnpaid } from './unpaid-orders';

const SHIPPER = {
  users_delivery_trips_shipper_user_idTousers: { select: { full_name: true } },
} as const;

type TripRow = Prisma.delivery_tripsGetPayload<{ include: typeof SHIPPER }>;

@Injectable()
export class PrismaTripReader implements TripReader {
  constructor(private readonly prisma: PrismaService) {}

  async day(date: string): Promise<StoredDay> {
    const day = toDateColumn(date);
    const [trips, waiting, leftOut] = await Promise.all([
      this.prisma.delivery_trips.findMany({
        where: { trip_date: day },
        include: {
          ...SHIPPER,
          deliveries: {
            select: { orders: { select: { delivery_address: true } } },
            orderBy: { stop_no: 'asc' },
          },
        },
      }),
      this.prisma.deliveries.findMany({
        where: { delivery_date: day, status: 'BOOKED', trip_id: null },
        include: { orders: true },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      }),
      lastLeftOut(this.prisma, date),
    ]);
    return {
      trips: trips.map(({ deliveries, ...trip }) => ({
        ...toStored(trip),
        stops: deliveries.map(({ orders }) => ({
          point: readPoint(orders.delivery_address),
        })),
      })),
      waiting: waiting.map(({ orders: order, ...row }) => ({
        deliveryId: row.id,
        orderId: order.id,
        orderCode: order.order_code,
        recipientName: order.recipient_name,
        address: readAddress(order.delivery_address).address,
        shift: row.shift as DeliveryShift,
      })),
      leftOut,
    };
  }

  async trip(tripId: string): Promise<TripWithStops | undefined> {
    const row = await this.prisma.delivery_trips.findUnique({
      where: { id: tripId },
      include: {
        ...SHIPPER,
        deliveries: {
          include: {
            orders: {
              include: { _count: { select: { ring_items: true } } },
            },
          },
          orderBy: { stop_no: 'asc' },
        },
      },
    });
    if (!row) return undefined;
    const { deliveries, ...trip } = row;
    const unpaid = await readUnpaid(
      this.prisma,
      deliveries.map(({ orders }) => orders),
    );
    return {
      ...toStored(trip),
      stops: deliveries.map(({ orders: order, ...stop }) => ({
        stopNo: stop.stop_no ?? 0,
        deliveryId: stop.id,
        orderId: order.id,
        orderCode: order.order_code,
        recipientName: order.recipient_name,
        recipientPhone: order.recipient_phone,
        ...readAddress(order.delivery_address),
        point: readPoint(order.delivery_address),
        arrivesAt: stop.estimated_arrival_at ?? undefined,
        ringCount: order._count.ring_items,
        status: stop.status as DeliveryState,
        isPaid: !unpaid.has(order.id),
      })),
    };
  }

  async candidates(
    trip: StoredTrip,
    shipperUserIds: readonly string[],
  ): Promise<TripCandidate[]> {
    const free = await readFreeShippers(this.prisma, trip, shipperUserIds);
    const shippers = await readShippers(this.prisma, free);
    return shippers.map(({ id, fullName }) => ({
      shipperUserId: id,
      fullName,
    }));
  }
}

function toStored(row: TripRow): Omit<StoredTrip, 'stops'> {
  return {
    id: row.id,
    code: row.trip_code,
    date: dayOf(row.trip_date),
    shift: row.shift as TripShift,
    status: row.status as TripState,
    shipperUserId: row.shipper_user_id,
    shipperName: row.users_delivery_trips_shipper_user_idTousers.full_name,
  };
}

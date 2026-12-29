import { Inject, Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  TRIP_REASONS,
  type DeliveryTripDetail,
  type TripListResponse,
} from '@app/contracts';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { Refusal } from '../../../shared/refusal';
import { DrivingTimes } from '../../../shared/roads/driving-times';
import { timeRoute } from '../../shared/domain/plan-day';
import type { StoredTrip } from '../domain/stored-trip';
import {
  toDeliveryTrip,
  toTripStop,
  tripsOf,
  unassignedOf,
  type TripFilter,
} from './trip-view';
import { TRIP_READER, type TripReader } from './trip.reader';

/** What every request about trips answers with. */
@Injectable()
export class TripViews {
  constructor(
    @Inject(TRIP_READER) private readonly trips: TripReader,
    private readonly settings: PlatformSettings,
    private readonly drivingTimes: DrivingTimes,
  ) {}

  async day(
    date: string,
    filter: TripFilter,
    now: Date,
  ): Promise<TripListResponse> {
    const day = await this.trips.day(date);
    const trips = tripsOf(day, filter);
    const minutes = await this.minutesOf(trips);
    return {
      items: trips.map((trip) => toDeliveryTrip(trip, minutes.get(trip.id))),
      unassigned: unassignedOf(day, date, filter.shift, now),
    };
  }

  /** `shipperUserIds`: active ones. Ask for them before a change, so its answer does not fail. */
  async detail(
    tripId: string,
    shipperUserIds: readonly string[],
  ): Promise<DeliveryTripDetail> {
    const trip = await this.trips.trip(tripId);
    if (!trip) throw new Refusal(TRIP_REASONS.NOT_FOUND);
    const isOpen = trip.status === 'DRAFT' || trip.status === 'PUBLISHED';
    const [minutes, candidates] = await Promise.all([
      this.minutesOf([trip]),
      isOpen ? this.trips.candidates(trip, shipperUserIds) : [],
    ]);
    return {
      trip: toDeliveryTrip(trip, minutes.get(trip.id)),
      stops: trip.stops.map(toTripStop),
      candidates,
    };
  }

  /** Without OSRM or the settings the trips are still worth showing. */
  private async minutesOf(
    trips: readonly StoredTrip[],
  ): Promise<ReadonlyMap<string, number>> {
    const driven = trips.filter(({ stops }) => stops.length);
    if (!driven.length) return new Map();
    try {
      const [stopMinutes, { store, secondsBetween }] = await Promise.all([
        this.settings.get('delivery_stop_minutes'),
        this.drivingTimes.within(
          driven.map(({ stops }) => stops.map(({ point }) => point)),
        ),
      ]);
      const driving = { stopMinutes, store, secondsBetween };
      return new Map(
        driven.map(({ id, stops }) => [id, timeRoute(stops, driving).minutes]),
      );
    } catch (error: unknown) {
      if (!(error instanceof RpcException)) throw error;
      return new Map();
    }
  }
}

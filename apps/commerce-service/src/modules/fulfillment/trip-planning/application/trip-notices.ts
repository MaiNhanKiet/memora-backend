import { Injectable } from '@nestjs/common';
import {
  SESSIONS,
  SHIPPER_TRIPS_PATH,
} from '../../../shared/deliveries/delivery-notices';
import { dayMonthYear } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import type { UntoldBookings } from './day-plan.repository';
import type { LateTrip } from './late-trips.port';
import type { TripDuty } from './trip.repository';

/** A variable of a notice has at most 500 characters. */
const CODES_SHOWN = 20;

/** Sent after the commit of the change, once for each change. */
@Injectable()
export class TripNotices {
  constructor(private readonly notices: Notices) {}

  assigned(duty: TripDuty): void {
    this.tellShipper('DELIVERY_TRIP_ASSIGNED', duty);
  }

  /** It is cancelled, or somebody else drives it. */
  takenAway(duty: TripDuty): void {
    this.tellShipper('DELIVERY_TRIP_CHANGED', duty);
  }

  withoutTrip({ date, deliveryIds, orderCodes }: UntoldBookings): void {
    if (!deliveryIds.length) return;
    const more = orderCodes.length - CODES_SHOWN;
    const codes = orderCodes.slice(0, CODES_SHOWN).join(', ');
    void this.notices.send({
      // Each booking is told once, so the first one is a name for all of them.
      eventKey: `delivery:${deliveryIds[0]}:without-trip`,
      notificationType: 'DELIVERY_EXCEPTION',
      roleCode: 'MANAGER',
      variables: {
        orderCode: more > 0 ? `${codes} và ${more} đơn khác` : codes,
        cause: 'NO_TRIP',
        deliveryDate: dayMonthYear(date),
        actionPath: `/admin/fulfillment/delivery-trips?date=${date}`,
      },
    });
  }

  late({ tripId, date, cause }: LateTrip): void {
    void this.notices.send({
      eventKey: `delivery-trip:${tripId}:late:${cause}`,
      notificationType: 'DELIVERY_TRIP_LATE',
      roleCode: 'MANAGER',
      variables: {
        tripDate: dayMonthYear(date),
        ...(cause === 'NOT_PUBLISHED' && { cause }),
        actionPath: `/admin/fulfillment/delivery-trips?date=${date}`,
      },
    });
  }

  private tellShipper(
    notificationType: 'DELIVERY_TRIP_ASSIGNED' | 'DELIVERY_TRIP_CHANGED',
    { tripId, date, shift, shipperUserId }: TripDuty,
  ): void {
    void this.notices.send({
      // A shipper can lose a trip and get it back.
      eventKey: `delivery-trip:${tripId}:${shipperUserId}:${Date.now()}`,
      notificationType,
      userId: shipperUserId,
      variables: {
        tripDate: dayMonthYear(date),
        deliverySession: SESSIONS[shift],
        actionPath: SHIPPER_TRIPS_PATH,
      },
    });
  }
}

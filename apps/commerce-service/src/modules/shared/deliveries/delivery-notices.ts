import { Injectable } from '@nestjs/common';
import type { DeliveryShift } from '@app/contracts';
import { dayMonthYear, vnd } from '../experience-grpc/notice-text';
import { Notices } from '../experience-grpc/notices';
import type { ShortenedTrip } from './close-gap';
import type { BookedDay } from './settle-hold';

/** As `deliverySession` of the notice catalog. */
export const SESSIONS: Readonly<Record<DeliveryShift, string>> = {
  MORNING: 'sáng',
  AFTERNOON: 'chiều',
  ALL_DAY: 'sáng hoặc chiều',
};

export interface DeliveredOrder {
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
}

/** The own trips of a shipper. */
export const SHIPPER_TRIPS_PATH = '/shipper/trips';

/** Sent after the commit. */
@Injectable()
export class DeliveryNotices {
  constructor(private readonly notices: Notices) {}

  /** `paidVnd`: the balance, when it was paid in the same step. */
  booked(
    { orderId, orderCode, customerId }: DeliveredOrder,
    { deliveryId, deliveryDate, shift }: BookedDay,
    paidVnd?: bigint,
  ): void {
    void this.notices.send({
      eventKey: `delivery:${deliveryId}:booked`,
      notificationType: 'DELIVERY_DATE_CONFIRMED',
      userId: customerId,
      variables: {
        orderCode,
        deliveryDate: dayMonthYear(deliveryDate),
        deliverySession: SESSIONS[shift],
        ...(paidVnd !== undefined && { paidAmount: vnd(paidVnd) }),
        actionPath: `/orders/${orderId}`,
      },
    });
  }

  /** Nothing for a trip that its shipper does not know yet. */
  tripShortened(trip: ShortenedTrip | undefined): void {
    if (!trip?.isPublished) return;
    void this.notices.send({
      eventKey: `delivery-trip:${trip.tripId}:without:${trip.deliveryId}`,
      notificationType: 'DELIVERY_TRIP_CHANGED',
      userId: trip.shipperUserId,
      variables: {
        tripDate: dayMonthYear(trip.tripDate),
        deliverySession: SESSIONS[trip.shift],
        actionPath: SHIPPER_TRIPS_PATH,
      },
    });
  }
}

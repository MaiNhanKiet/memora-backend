import {
  TRIP_SHIFTS,
  type DeliveryTrip,
  type TripShift,
  type TripState,
  type TripStop,
  type UnassignedDelivery,
} from '@app/contracts';
import { arrivalWindow } from '../../../shared/deliveries/arrival-window';
import { settledTimes } from '../../../shared/deliveries/lost-parcels';
import { backBy, leavesAt, shiftsToCome } from '../../shared/domain/trip-times';
import { isTooLate, takesShift } from '../domain/day-trips';
import type {
  StoredDay,
  StoredStop,
  StoredTrip,
  WaitingBooking,
} from '../domain/stored-trip';
import { tripNoOf } from '../domain/trip-code';

export interface TripFilter {
  readonly shift?: TripShift;
  readonly status?: TripState;
}

/** The morning first, then by number. */
export function tripsOf(
  { trips }: StoredDay,
  { shift, status }: TripFilter,
): StoredTrip[] {
  const place = (trip: StoredTrip) => TRIP_SHIFTS.indexOf(trip.shift);
  return trips
    .filter(
      (trip) =>
        (!shift || trip.shift === shift) && (!status || trip.status === status),
    )
    .sort((a, b) => place(a) - place(b) || tripNoOf(a.code) - tripNoOf(b.code));
}

/** A booking that takes either half is in both of them. */
export function unassignedOf(
  { waiting, leftOut, hadTrip }: StoredDay,
  date: string,
  shift: TripShift | undefined,
  now: Date,
): UnassignedDelivery[] {
  const toCome = shiftsToCome(date, now);
  const causeOf = (booking: WaitingBooking) =>
    isTooLate(booking.shift, toCome)
      ? 'TOO_LATE'
      : (leftOut?.get(booking.deliveryId) ??
        (hadTrip.has(booking.deliveryId) ? 'TAKEN_OFF' : 'NEW'));
  return waiting
    .filter((booking) => !shift || takesShift(booking.shift, shift))
    .map((booking) => ({ ...booking, cause: causeOf(booking) }));
}

export function toDeliveryTrip(
  trip: StoredTrip,
  minutes: number | undefined,
): DeliveryTrip {
  return {
    tripId: trip.id,
    tripCode: trip.code,
    tripDate: trip.date,
    shift: trip.shift,
    status: trip.status,
    shipperUserId: trip.shipperUserId,
    shipperName: trip.shipperName,
    stopCount: trip.stops.length,
    minutes,
    startsAt: leavesAt(trip.date, trip.shift).toISOString(),
    backBy: backBy(trip.date, trip.shift).toISOString(),
  };
}

export function toTripStop(
  {
    point,
    arrivesAt,
    deliveredAt,
    returnedAt,
    isLost,
    parcelIssueAt,
    arrivingToldAt,
    evidence: _evidence,
    ...stop
  }: StoredStop,
  {
    evidenceUrl,
    isCodeLocked,
  }: { readonly evidenceUrl?: string; readonly isCodeLocked?: boolean },
): TripStop {
  const arrival = arrivesAt && arrivalWindow(arrivesAt);
  return {
    ...stop,
    ...point,
    estimatedFrom: arrival?.from.toISOString(),
    estimatedTo: arrival?.to.toISOString(),
    deliveredAt: deliveredAt?.toISOString(),
    ...settledTimes(returnedAt, isLost),
    parcelIssueAt: parcelIssueAt?.toISOString(),
    arrivingToldAt: arrivingToldAt?.toISOString(),
    evidenceUrl,
    isCodeLocked,
  };
}

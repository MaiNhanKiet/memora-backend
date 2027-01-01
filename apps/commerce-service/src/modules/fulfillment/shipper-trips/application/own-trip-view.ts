import type { ShipperStop, ShipperTrip } from '@app/contracts';
import { arrivalWindow } from '../../../shared/deliveries/arrival-window';
import { settledTimes } from '../../../shared/deliveries/lost-parcels';
import { backBy, leavesAt } from '../../shared/domain/trip-times';
import type { OwnStop, OwnTrip } from '../domain/own-trip';

export function toShipperTrip(trip: OwnTrip): ShipperTrip {
  const isOpen = ({ status }: { status: string }) =>
    status === 'BOOKED' || status === 'OUT_FOR_DELIVERY';
  return {
    tripId: trip.id,
    tripCode: trip.code,
    tripDate: trip.date,
    shift: trip.shift,
    status: trip.status,
    stopCount: trip.stops.length,
    doneCount: trip.stops.filter((stop) => !isOpen(stop)).length,
    startsAt: leavesAt(trip.date, trip.shift).toISOString(),
    backBy: backBy(trip.date, trip.shift).toISOString(),
    startedAt: trip.startedAt?.toISOString(),
    closedAt: trip.closedAt?.toISOString(),
  };
}

/** Where people live and their numbers are only for the time of the trip. */
export function toShipperStop(stop: OwnStop, isClosed: boolean): ShipperStop {
  const arrival = stop.arrivesAt && arrivalWindow(stop.arrivesAt);
  return {
    stopNo: stop.stopNo,
    deliveryId: stop.deliveryId,
    orderId: stop.orderId,
    orderCode: stop.orderCode,
    recipientName: stop.recipientName,
    ...(!isClosed && {
      recipientPhone: stop.recipientPhone,
      address: stop.address,
      addressNote: stop.addressNote,
      ...stop.point,
    }),
    estimatedFrom: arrival?.from.toISOString(),
    estimatedTo: arrival?.to.toISOString(),
    ringCount: stop.ringCount,
    status: stop.status,
    deliveredAt: stop.deliveredAt?.toISOString(),
    failureReason: stop.failureReason,
    ...settledTimes(stop.returnedAt, stop.isLost),
    parcelIssue: stop.parcelIssue,
    parcelIssueAt: stop.parcelIssueAt?.toISOString(),
    arrivingToldAt: stop.arrivingToldAt?.toISOString(),
  };
}

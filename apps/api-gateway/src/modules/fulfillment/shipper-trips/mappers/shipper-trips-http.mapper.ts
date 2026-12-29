import type {
  ShipperStop,
  ShipperTrip,
  ShipperTripDetail,
} from '@app/contracts';
import type {
  ShipperStopDto,
  ShipperTripDetailDto,
  ShipperTripDto,
} from '../dto/shipper-trips.response.dto';

export function toShipperTripDto(trip: ShipperTrip): ShipperTripDto {
  return {
    tripId: trip.tripId,
    tripCode: trip.tripCode,
    tripDate: trip.tripDate,
    shift: trip.shift,
    status: trip.status,
    stopCount: trip.stopCount ?? 0,
    doneCount: trip.doneCount ?? 0,
    startsAt: trip.startsAt,
    backBy: trip.backBy,
    startedAt: trip.startedAt ?? null,
    closedAt: trip.closedAt ?? null,
  };
}

export function toShipperTripDetailDto({
  trip,
  stops = [],
}: ShipperTripDetail): ShipperTripDetailDto {
  return { ...toShipperTripDto(trip), stops: stops.map(toShipperStopDto) };
}

function toShipperStopDto(stop: ShipperStop): ShipperStopDto {
  return {
    stopNo: stop.stopNo,
    deliveryId: stop.deliveryId,
    orderId: stop.orderId,
    orderCode: stop.orderCode,
    recipientName: stop.recipientName,
    recipientPhone: stop.recipientPhone ?? null,
    address: stop.address ?? null,
    addressNote: stop.addressNote ?? null,
    lat: stop.lat ?? null,
    lng: stop.lng ?? null,
    estimatedFrom: stop.estimatedFrom ?? null,
    estimatedTo: stop.estimatedTo ?? null,
    ringCount: stop.ringCount,
    status: stop.status,
    deliveredAt: stop.deliveredAt ?? null,
    failureReason: stop.failureReason ?? null,
    returnedAt: stop.returnedAt ?? null,
    lostAt: stop.lostAt ?? null,
    parcelIssue: stop.parcelIssue ?? null,
    parcelIssueAt: stop.parcelIssueAt ?? null,
    arrivingToldAt: stop.arrivingToldAt ?? null,
  };
}

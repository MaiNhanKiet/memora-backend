import type {
  DeliveryTrip,
  DeliveryTripDetail,
  TripListResponse,
  TripPlanResponse,
  TripStop,
  UnassignedDelivery,
} from '@app/contracts';
import type {
  DeliveryTripDayDto,
  DeliveryTripDetailDto,
  DeliveryTripDto,
  DeliveryTripStopDto,
  ListedDeliveryDayDto,
  PlannedDeliveryDayDto,
  UnassignedDeliveryDto,
} from '../dto/delivery-trips.response.dto';

function toDeliveryTripDto(trip: DeliveryTrip): DeliveryTripDto {
  return {
    tripId: trip.tripId,
    tripCode: trip.tripCode,
    tripDate: trip.tripDate,
    shift: trip.shift,
    status: trip.status,
    shipperUserId: trip.shipperUserId,
    shipperName: trip.shipperName,
    stopCount: trip.stopCount ?? 0,
    minutes: trip.minutes ?? null,
    startsAt: trip.startsAt,
    backBy: trip.backBy,
  };
}

function toUnassignedDeliveryDto(
  booking: UnassignedDelivery,
): UnassignedDeliveryDto {
  return {
    deliveryId: booking.deliveryId,
    orderId: booking.orderId,
    orderCode: booking.orderCode,
    recipientName: booking.recipientName,
    recipientPhone: booking.recipientPhone ?? null,
    address: booking.address,
    shift: booking.shift,
    cause: booking.cause,
  };
}

function toStopDto(stop: TripStop): DeliveryTripStopDto {
  return {
    stopNo: stop.stopNo,
    deliveryId: stop.deliveryId,
    orderId: stop.orderId,
    orderCode: stop.orderCode,
    recipientName: stop.recipientName,
    recipientPhone: stop.recipientPhone ?? null,
    address: stop.address,
    addressNote: stop.addressNote ?? null,
    lat: stop.lat,
    lng: stop.lng,
    estimatedFrom: stop.estimatedFrom ?? null,
    estimatedTo: stop.estimatedTo ?? null,
    ringCount: stop.ringCount,
    status: stop.status,
    isPaid: stop.isPaid ?? false,
    deliveredAt: stop.deliveredAt ?? null,
    failureReason: stop.failureReason ?? null,
    faultParty: stop.faultParty ?? null,
    failureNote: stop.failureNote ?? null,
    evidenceUrl: stop.evidenceUrl ?? null,
    returnedAt: stop.returnedAt ?? null,
    lostAt: stop.lostAt ?? null,
    parcelIssue: stop.parcelIssue ?? null,
    parcelIssueAt: stop.parcelIssueAt ?? null,
    arrivingToldAt: stop.arrivingToldAt ?? null,
    isCodeLocked: stop.isCodeLocked ?? null,
  };
}

export function toListedDeliveryDayDto({
  isPlanned = false,
  plannedFrom,
  waitingSameDayCount = 0,
  ...day
}: TripListResponse): ListedDeliveryDayDto {
  return {
    ...toDeliveryTripDayDto(day),
    isPlanned,
    plannedFrom: plannedFrom ?? null,
    waitingSameDayCount,
  };
}

function toDeliveryTripDayDto({
  items = [],
  unassigned = [],
}: Pick<TripListResponse, 'items' | 'unassigned'>): DeliveryTripDayDto {
  return {
    trips: items.map(toDeliveryTripDto),
    unassigned: unassigned.map(toUnassignedDeliveryDto),
  };
}

export function toPlannedDeliveryDayDto({
  leftOutCount = 0,
  ...day
}: TripPlanResponse): PlannedDeliveryDayDto {
  return { leftOutCount, ...toDeliveryTripDayDto(day) };
}

export function toDeliveryTripDetailDto({
  trip,
  stops = [],
  candidates = [],
}: DeliveryTripDetail): DeliveryTripDetailDto {
  return {
    ...toDeliveryTripDto(trip),
    stops: stops.map(toStopDto),
    candidates: candidates.map(({ shipperUserId, fullName }) => ({
      shipperUserId,
      fullName,
    })),
  };
}

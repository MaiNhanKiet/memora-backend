import type { ListedDeliveryRequest, SameDayPlan } from '@app/contracts';
import {
  toDeliveryRequestDto,
  toOrderAddressDto,
} from '../../../ordering/checkout-orders/mappers/orders-http.mapper';
import { toDeliveryAppointmentDto } from '../../delivery-booking/mappers/delivery-booking-http.mapper';
import type {
  ListedDeliveryRequestDto,
  SameDayPlanDto,
} from '../dto/delivery-requests.response.dto';

export function toListedDeliveryRequestDto(
  listed: ListedDeliveryRequest,
): ListedDeliveryRequestDto {
  return {
    ...toDeliveryRequestDto(listed.request),
    orderId: listed.orderId,
    orderCode: listed.orderCode,
    customerName: listed.customerName,
    recipientName: listed.recipientName,
    recipientPhone: listed.recipientPhone ?? null,
    orderAddress: listed.orderAddress
      ? toOrderAddressDto(listed.orderAddress)
      : null,
    distanceKm: listed.distanceKm ?? null,
    booking: listed.booking ? toDeliveryAppointmentDto(listed.booking) : null,
    isPaid: listed.isPaid ?? false,
    canChangeFee: listed.canChangeFee ?? false,
  };
}

export function toSameDayPlanDto({
  date,
  decideFrom,
  decideUntil,
  requests = [],
  trips = [],
}: SameDayPlan): SameDayPlanDto {
  return {
    date,
    decideFrom,
    decideUntil,
    requests: requests.map(({ request, fits, cause }) => ({
      ...toListedDeliveryRequestDto(request),
      fits: fits ?? false,
      cause: cause ?? null,
    })),
    trips: trips.map(({ shift, minutes, startsAt, backBy, stops = [] }) => ({
      shift,
      minutes,
      startsAt,
      backBy,
      stops: stops.map((stop) => ({
        orderId: stop.orderId,
        orderCode: stop.orderCode,
        address: stop.address,
        requestId: stop.requestId ?? null,
        estimatedAt: stop.estimatedAt,
      })),
    })),
  };
}

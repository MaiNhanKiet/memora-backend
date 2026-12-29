import type { DeliverySlotListResponse, OrderDelivery } from '@app/contracts';
import type {
  DeliveryAppointmentDto,
  DeliverySlotsDto,
} from '../dto/delivery-booking.response.dto';

export function toDeliverySlotsDto({
  days = [],
  current,
}: DeliverySlotListResponse): DeliverySlotsDto {
  return {
    days: days.map(({ date, weekday, shifts = [] }) => ({
      date,
      weekday,
      shifts: shifts.map(({ shift, isFree, blockedBy }) => ({
        shift,
        isFree: isFree ?? false,
        blockedBy: blockedBy ?? null,
      })),
    })),
    current: current ? toDeliveryAppointmentDto(current) : null,
  };
}

export function toDeliveryAppointmentDto(
  delivery: OrderDelivery,
): DeliveryAppointmentDto {
  return {
    deliveryId: delivery.deliveryId,
    deliveryDate: delivery.deliveryDate,
    shift: delivery.shift,
    status: delivery.status,
    holdExpiresAt: delivery.holdExpiresAt ?? null,
    estimatedFrom: delivery.estimatedFrom ?? null,
    estimatedTo: delivery.estimatedTo ?? null,
    deliveredAt: delivery.deliveredAt ?? null,
    failureReason: delivery.failureReason ?? null,
    returnedAt: delivery.returnedAt ?? null,
  };
}

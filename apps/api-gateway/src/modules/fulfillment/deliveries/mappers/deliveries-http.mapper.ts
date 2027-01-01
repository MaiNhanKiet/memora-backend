import type { StaffDelivery } from '@app/contracts';
import type { StaffDeliveryDto } from '../dto/deliveries.response.dto';

export function toStaffDeliveryDto(delivery: StaffDelivery): StaffDeliveryDto {
  return {
    deliveryId: delivery.deliveryId,
    orderId: delivery.orderId,
    orderCode: delivery.orderCode,
    recipientName: delivery.recipientName,
    recipientPhone: delivery.recipientPhone ?? null,
    address: delivery.address ?? null,
    deliveryDate: delivery.deliveryDate,
    shift: delivery.shift,
    status: delivery.status,
    tripId: delivery.tripId ?? null,
    tripCode: delivery.tripCode ?? null,
    stopNo: delivery.stopNo ?? null,
    estimatedFrom: delivery.estimatedFrom ?? null,
    estimatedTo: delivery.estimatedTo ?? null,
    deliveredAt: delivery.deliveredAt ?? null,
    failureReason: delivery.failureReason ?? null,
    faultParty: delivery.faultParty ?? null,
    returnedAt: delivery.returnedAt ?? null,
    lostAt: delivery.lostAt ?? null,
    failureNote: delivery.failureNote ?? null,
    evidenceUrl: delivery.evidenceUrl ?? null,
    returnCondition: delivery.returnCondition ?? null,
    returnNote: delivery.returnNote ?? null,
    createdAt: delivery.createdAt,
  };
}

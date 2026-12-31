import type {
  OrderActionCounts,
  OrderDetail,
  OrderEvent,
  OrderListItem,
  OrderPayment,
  OrderRing,
  OrderStageCounts,
} from '@app/contracts';
import {
  toOrderDeliveryDto,
  toOrderFieldsDto,
  toOrderListItemDto,
  toOrderRingDto,
} from '../../checkout-orders/mappers/orders-http.mapper';
import { toOrderPaymentDto } from '../../payments/mappers/order-payment-http.mapper';
import { toAdminOrderShortageDto } from '../../shortages/mappers/shortages-http.mapper';
import type {
  AdminOrderDto,
  AdminOrderListItemDto,
  AdminOrderPaymentDto,
  AdminOrderRingDto,
  OrderActionCountsDto,
  OrderEventDto,
  OrderStageCountsDto,
} from '../dto/admin-orders.response.dto';

export function toAdminOrderListItemDto(
  order: OrderListItem,
): AdminOrderListItemDto {
  return {
    ...toOrderListItemDto(order),
    recipientName: order.recipientName ?? '',
    recipientPhone: order.recipientPhone ?? null,
    waitingForStock: order.waitingForStock ?? false,
    waitingForFingerprint: order.waitingForFingerprint ?? false,
  };
}

/** `showsTrips`: the reader has `delivery.manage` or `order.manage`. */
export function toAdminOrderDto(
  order: OrderDetail,
  showsTrips: boolean,
): AdminOrderDto {
  const { customer } = order;
  return {
    ...toOrderFieldsDto(order),
    deliveries: (order.deliveries ?? []).map((delivery) => ({
      ...toOrderDeliveryDto(delivery),
      tripId: (showsTrips && delivery.tripId) || null,
      tripCode: (showsTrips && delivery.tripCode) || null,
    })),
    customer: customer
      ? {
          userId: customer.userId,
          fullName: customer.fullName,
          accountType: customer.accountType,
          email: customer.email ?? null,
        }
      : null,
    depositKeepableFrom: order.depositKeepableFrom ?? null,
    rings: (order.rings ?? []).map(toAdminOrderRingDto),
    payments: (order.payments ?? []).map(toAdminOrderPaymentDto),
    shortages: (order.shortages ?? []).map(toAdminOrderShortageDto),
  };
}

export function toOrderStageCountsDto(
  counts: OrderStageCounts,
): OrderStageCountsDto {
  return {
    pendingDeposit: counts.pendingDeposit ?? 0,
    processing: counts.processing ?? 0,
    readyForFulfillment: counts.readyForFulfillment ?? 0,
    deliveryFailed: counts.deliveryFailed ?? 0,
    refundPending: counts.refundPending ?? 0,
    completed: counts.completed ?? 0,
    cancelled: counts.cancelled ?? 0,
  };
}

export function toOrderActionCountsDto(
  counts: OrderActionCounts,
): OrderActionCountsDto {
  return {
    waitingForStock: counts.waitingForStock ?? 0,
    waitingForFingerprint: counts.waitingForFingerprint ?? 0,
    readyToAssign: counts.readyToAssign ?? 0,
    refundPending: counts.refundPending ?? 0,
  };
}

export function toOrderEventDto(event: OrderEvent): OrderEventDto {
  const { actor, changesJson } = event;
  return {
    eventId: event.eventId,
    action: event.action,
    at: event.at,
    actor: actor ? { userId: actor.userId, fullName: actor.fullName } : null,
    changes: changesJson
      ? (JSON.parse(changesJson) as Record<string, unknown>)
      : null,
  };
}

function toAdminOrderRingDto(ring: OrderRing): AdminOrderRingDto {
  return {
    ...toOrderRingDto(ring),
    components: (ring.components ?? []).map((component) => ({
      componentId: component.componentId,
      componentType: component.componentType,
      sku: component.sku ?? null,
      name: component.name ?? null,
      positionCode: component.positionCode ?? null,
      quantity: component.quantity,
      quantityHeld: component.quantityHeld ?? 0,
      allocations: (component.allocations ?? []).map((allocation) => ({
        allocationId: allocation.allocationId,
        lotId: allocation.lotId,
        lotCode: allocation.lotCode,
        quantity: allocation.quantity,
        status: allocation.status,
      })),
    })),
    waitingForStock: ring.waitingForStock ?? false,
    rework: ring.rework
      ? {
          reason: ring.rework.reason,
          note: ring.rework.note,
          decidedAt: ring.rework.decidedAt,
        }
      : null,
  };
}

function toAdminOrderPaymentDto(payment: OrderPayment): AdminOrderPaymentDto {
  return {
    ...toOrderPaymentDto(payment),
    transactionCode: payment.transactionCode ?? null,
  };
}

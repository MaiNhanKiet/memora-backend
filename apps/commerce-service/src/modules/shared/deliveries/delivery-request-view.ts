import type {
  DeliveryRequest,
  DeliveryRequestAddress,
  DeliveryRequestState,
  DeliveryRequestType,
  DeliveryShift,
  DeliveryState,
  OrderDelivery,
} from '@app/contracts';
import type { deliveries, Prisma } from '../../../../generated/prisma/client';
import { dayOf } from './delivery-days';

export const WITH_DELIVERY = {
  deliveries: true,
} as const satisfies Prisma.delivery_requestsInclude;

export type RequestRow = Prisma.delivery_requestsGetPayload<{
  include: typeof WITH_DELIVERY;
}>;

export function toDeliveryRequest(
  { deliveries: delivery, ...row }: RequestRow,
  orderFeeVnd: bigint,
): DeliveryRequest {
  const isSupport = row.request_type === 'SUPPORT';
  return {
    requestId: row.id,
    requestType: row.request_type as DeliveryRequestType,
    status: row.status as DeliveryRequestState,
    customerNote: row.customer_note ?? undefined,
    // The same keys as in the program.
    deliveryAddress:
      (row.delivery_address as unknown as DeliveryRequestAddress | null) ??
      undefined,
    delivery: delivery ? toOfferedDelivery(delivery) : undefined,
    feeVnd:
      delivery && isSupport
        ? String(row.proposed_fee_vnd ?? orderFeeVnd)
        : undefined,
    replyNote: row.reply_note ?? undefined,
    createdAt: row.created_at.toISOString(),
    repliedAt: row.replied_at?.toISOString(),
  };
}

export function toOfferedDelivery(row: deliveries): OrderDelivery {
  return {
    deliveryId: row.id,
    deliveryDate: dayOf(row.delivery_date),
    shift: row.shift as DeliveryShift,
    status: row.status as DeliveryState,
    holdExpiresAt:
      row.status === 'HOLD' ? row.hold_expires_at?.toISOString() : undefined,
  };
}

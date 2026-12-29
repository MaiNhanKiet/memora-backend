import { DELIVERY_REQUEST_REASONS } from '@app/contracts';
import type {
  orders,
  payments,
  Prisma,
} from '../../../../../generated/prisma/client';
import type { DeliveredOrder } from '../../../shared/deliveries/delivery-notices';
import {
  WITH_DELIVERY,
  type RequestRow,
} from '../../../shared/deliveries/delivery-request-view';
import { isWayLocked } from '../../../shared/deliveries/way-lock';
import { lockOrder } from '../../../shared/orders/lock-order';
import { Refusal } from '../../../shared/refusal';
import type { OrderToDeliver } from '../../delivery-booking/domain/delivery-choice';

export interface LockedRequest {
  readonly order: orders;
  readonly payments: readonly payments[];
  readonly request: RequestRow;
}

/** With its order and the payments locked. 404 for an order of somebody else. */
export async function lockRequest(
  tx: Prisma.TransactionClient,
  {
    requestId,
    orderId,
    customerId,
  }: {
    readonly requestId: string;
    readonly orderId?: string;
    readonly customerId?: string;
  },
): Promise<LockedRequest> {
  const found = await tx.delivery_requests.findFirst({
    where: {
      id: requestId,
      order_id: orderId,
      orders: { customer_id: customerId },
    },
    select: { order_id: true },
  });
  if (!found) throw new Refusal(DELIVERY_REQUEST_REASONS.NOT_FOUND);
  const { order, payments } = await lockOrder(tx, found.order_id);
  const request = await tx.delivery_requests.findUniqueOrThrow({
    where: { id: requestId },
    include: WITH_DELIVERY,
  });
  return { order, payments, request };
}

/** Its day became the hold of the customer, which waits for the money. */
export function isAccepted({ deliveries: delivery }: RequestRow): boolean {
  return delivery?.status === 'HOLD';
}

/** The order as it is when the customer agrees. */
export function asAgreed(
  order: orders,
  { delivery_address }: Pick<RequestRow, 'delivery_address'>,
  feeVnd: bigint | null | undefined,
): orders {
  return {
    ...order,
    ...(delivery_address !== null && {
      fulfillment_method: 'DELIVERY',
      delivery_address,
    }),
    delivery_fee_vnd: feeVnd ?? order.delivery_fee_vnd,
  };
}

/** The address and the fee stay as they are (FUL-13). */
export function isWayFixed(
  rows: readonly payments[],
  { deliveries }: Pick<OrderToDeliver, 'deliveries'>,
): boolean {
  return isWayLocked(
    rows.map(({ payment_type: type, status }) => ({ type, status })),
    deliveries,
  );
}

export function toDeliveredOrder(order: orders): DeliveredOrder {
  return {
    orderId: order.id,
    orderCode: order.order_code,
    customerId: order.customer_id,
  };
}

import type { DeliveryRequestAddress } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import {
  toDeliveryRequest,
  toOfferedDelivery,
  WITH_DELIVERY,
} from '../../../shared/deliveries/delivery-request-view';
import type { V3Client } from '../../../shared/v3-client';
import { readPoint } from '../../shared/infrastructure/delivery-stops';
import { readUnpaid } from '../../shared/infrastructure/ready-orders';
import { toStored } from '../../delivery-booking/infrastructure/order-to-deliver';
import type { ListedRequest } from '../application/staff-request.repository';
import { isWayFixed, toDeliveredOrder } from './locked-request';

const WITH_ORDER = {
  ...WITH_DELIVERY,
  orders: { include: { users: { select: { full_name: true } } } },
} as const satisfies Prisma.delivery_requestsInclude;

/** What the shop sees of each of them, oldest first. */
export async function readListed(
  db: V3Client,
  where: Prisma.delivery_requestsWhereInput,
  page?: { readonly skip: number; readonly take: number },
): Promise<ListedRequest[]> {
  const rows = await db.delivery_requests.findMany({
    where,
    include: WITH_ORDER,
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    ...page,
  });
  const orders = rows.map((row) => row.orders);
  const ofOrders = { order_id: { in: orders.map(({ id }) => id) } };
  const unpaid = await readUnpaid(db, orders);
  const payments = await db.payments.findMany({ where: ofOrders });
  const deliveries = await db.deliveries.findMany({
    where: { ...ofOrders, status: { not: 'CANCELLED' } },
  });
  return rows.map(({ orders: order, ...request }) => {
    const own = deliveries.filter(({ order_id }) => order_id === order.id);
    const booking = own.find(
      ({ status }) => status === 'BOOKED' || status === 'OUT_FOR_DELIVERY',
    );
    const canChangeFee = !isWayFixed(
      payments.filter(({ order_id }) => order_id === order.id),
      { deliveries: own.map(toStored) },
    );
    const address = request.delivery_address ?? order.delivery_address;
    return {
      view: {
        request: toDeliveryRequest(request, order.delivery_fee_vnd),
        orderId: order.id,
        orderCode: order.order_code,
        customerName: order.users.full_name,
        recipientName: order.recipient_name,
        recipientPhone: order.recipient_phone ?? undefined,
        // The same keys as in the program.
        orderAddress:
          (order.delivery_address as unknown as DeliveryRequestAddress | null) ??
          undefined,
        booking: booking && toOfferedDelivery(booking),
        isPaid: !unpaid.has(order.id),
        canChangeFee,
      },
      order: toDeliveredOrder(order),
      point: address ? readPoint(address) : undefined,
    };
  });
}

export async function requireListed(
  db: V3Client,
  requestId: string,
): Promise<ListedRequest> {
  const [item] = await readListed(db, { id: requestId });
  return item;
}

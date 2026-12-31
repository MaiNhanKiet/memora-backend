import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { computeTotalPages, getPaginationOffset } from '@app/common';
import {
  ORDER_REASONS,
  ORDER_STATUSES,
  type OrderDetail,
  type OrderListItem,
  type OrderListRequest,
  type OrderRequest,
  type OrderRing,
  type OrderRingRequest,
  type OrderTimeline,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { requireBuyer } from '../../../shared/buyer';
import { failureLimit } from '../../shared/application/failure-limit';
import { refusal } from '../../shared/application/order-errors';
import { toOrderRing } from '../../shared/application/order-view';
import { OrderViews } from '../../shared/application/order-views';
import { customerActions } from '../../shared/domain/customer-actions';
import { isStoreOnly } from '../../shared/domain/delivery-progress';
import { orderTimeline } from '../domain/order-timeline';
import {
  ORDER_QUERIES,
  type ListedOrder,
  type OrderQueries,
} from './order-queries.port';

/** What a buyer sees of their orders. */
@Injectable()
export class BuyerOrdersUseCases {
  constructor(
    private readonly orders: OrderViews,
    private readonly settings: PlatformSettings,
    @Inject(ORDER_QUERIES) private readonly queries: OrderQueries,
  ) {}

  async list({
    actor,
    pagination: { page, limit },
    status,
  }: OrderListRequest): Promise<PaginatedGrpcResult<OrderListItem>> {
    const { customerId } = requireBuyer(actor);
    if (status && !ORDER_STATUSES.includes(status)) {
      throw new BadRequestException('Invalid filter');
    }
    const { items, total } = await this.queries.list(
      { customerId, status: status || undefined },
      getPaginationOffset(page, limit),
    );
    const maxFailures = await failureLimit(
      this.settings,
      items.map(({ delivery }) => delivery),
    );
    return {
      data: items.map((order) => toListItem(order, maxFailures)),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  async get({ actor, orderId }: OrderRequest): Promise<OrderDetail> {
    const { customerId } = requireBuyer(actor);
    return this.orders.detail(await this.orders.require(orderId, customerId));
  }

  async ring({
    actor,
    orderId,
    ringItemId,
  }: OrderRingRequest): Promise<OrderRing> {
    const { customerId } = requireBuyer(actor);
    const order = await this.orders.withDays(
      await this.orders.require(orderId, customerId),
    );
    const ring = order.rings.find(({ id }) => id === ringItemId.toLowerCase());
    if (!ring) throw refusal(ORDER_REASONS.RING_NOT_FOUND);
    return this.orders.show((viewer) => toOrderRing(order, ring, viewer));
  }

  async timeline({ actor, orderId }: OrderRequest): Promise<OrderTimeline> {
    const { customerId } = requireBuyer(actor);
    const order = await this.orders.require(orderId, customerId);
    const [events, deliverySteps] = await Promise.all([
      this.queries.events(order.id),
      this.queries.deliverySteps(order.id),
    ]);
    return {
      items: orderTimeline(order, events, deliverySteps).map(
        ({ code, at }) => ({
          code,
          at: at.toISOString(),
        }),
      ),
    };
  }
}

export function toListItem(
  order: ListedOrder,
  maxFailures: number,
  now = new Date(),
): OrderListItem {
  return {
    orderId: order.id,
    orderCode: order.orderCode,
    status: order.status,
    fulfillmentMethod: order.fulfillmentMethod,
    ringCount: order.ringCount,
    firstRingName: order.firstRingName,
    totalVnd: String(order.totalVnd),
    createdAt: order.createdAt.toISOString(),
    depositExpiresAt: order.depositExpiresAt?.toISOString(),
    customerActions: customerActions(
      {
        ...order,
        waitsForFingerprint: order.waitingForFingerprint,
        isPaid: order.paidVnd >= order.totalVnd,
        isStoreOnly: isStoreOnly(order.delivery, maxFailures),
      },
      now,
    ),
    deliveryDate: order.booked?.date,
    deliveryShift: order.booked?.shift,
  };
}

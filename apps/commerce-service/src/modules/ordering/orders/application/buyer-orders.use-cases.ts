import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import {
  computeTotalPages,
  getPaginationOffset,
  ReasonedException,
} from '@app/common';
import {
  ORDER_REASONS,
  ORDER_STATUSES,
  type OrderDetail,
  type OrderFulfillmentRequest,
  type OrderListItem,
  type OrderListRequest,
  type OrderRequest,
  type OrderRing,
  type OrderRingRequest,
  type OrderTimeline,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { requireBuyer } from '../../shared/application/buyer';
import { DeliveryFees } from '../../shared/application/delivery-fees';
import {
  readFulfillment,
  readRecipient,
} from '../../shared/application/fulfillment-choice';
import { refusal } from '../../shared/application/order-errors';
import { toOrderRing } from '../../shared/application/order-view';
import { OrderViews } from '../../shared/application/order-views';
import { customerActions } from '../../shared/domain/customer-actions';
import { isFulfillmentOpen } from '../domain/fulfillment-lock';
import { orderTimeline } from '../domain/order-timeline';
import {
  FULFILLMENT_REPOSITORY,
  type FulfillmentRepository,
} from './fulfillment.repository';
import {
  ORDER_QUERIES,
  type ListedOrder,
  type OrderQueries,
} from './order-queries.port';

/** What a buyer sees and changes of their orders. */
@Injectable()
export class BuyerOrdersUseCases {
  constructor(
    private readonly orders: OrderViews,
    private readonly fees: DeliveryFees,
    @Inject(ORDER_QUERIES) private readonly queries: OrderQueries,
    @Inject(FULFILLMENT_REPOSITORY)
    private readonly fulfillment: FulfillmentRepository,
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
    return {
      data: items.map((order) => toListItem(order)),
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
    const order = await this.orders.require(orderId, customerId);
    const ring = order.rings.find(({ id }) => id === ringItemId.toLowerCase());
    if (!ring) throw refusal(ORDER_REASONS.RING_NOT_FOUND);
    return this.orders.show((viewer) => toOrderRing(order, ring, viewer));
  }

  async timeline({ actor, orderId }: OrderRequest): Promise<OrderTimeline> {
    const { customerId } = requireBuyer(actor);
    const order = await this.orders.require(orderId, customerId);
    const events = await this.queries.events(order.id);
    return {
      items: orderTimeline(order, events).map(({ code, at }) => ({
        code,
        at: at.toISOString(),
      })),
    };
  }

  /** The whole choice at once, until the balance is paid (ORD-16). */
  async changeFulfillment(
    request: OrderFulfillmentRequest,
    now = new Date(),
  ): Promise<OrderDetail> {
    const { customerId } = requireBuyer(request.actor);
    const choice = readFulfillment(request);
    const recipient = readRecipient(request);
    const order = await this.orders.require(request.orderId, customerId);
    if (!isFulfillmentOpen(order)) {
      throw refusal(ORDER_REASONS.FULFILLMENT_LOCKED);
    }
    const delivery = await this.fees.quote(choice);
    if ('issue' in delivery) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        ORDER_REASONS.DELIVERY_NOT_POSSIBLE,
        [delivery.issue],
      );
    }
    const refused = await this.fulfillment.change({
      orderId: order.id,
      choice,
      recipient,
      feeVnd: delivery.feeVnd,
      actorUserId: customerId,
      now,
    });
    if (refused) throw refusal(refused);
    return this.orders.detail(await this.orders.require(order.id, customerId));
  }
}

export function toListItem(
  order: ListedOrder,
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
      { ...order, waitsForFingerprint: order.waitingForFingerprint },
      now,
    ),
  };
}

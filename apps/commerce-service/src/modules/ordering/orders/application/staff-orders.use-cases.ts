import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { computeTotalPages, getPaginationOffset } from '@app/common';
import {
  ORDER_LIMITS,
  ORDER_STATUSES,
  ORDER_WAITS,
  type OrderActionCounts,
  type OrderDetail,
  type OrderEventListResponse,
  type OrderListItem,
  type OrderStaffListRequest,
  type OrderStaffRequest,
  type OrderStageCounts,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { OrderViews } from '../../shared/application/order-views';
import { toListItem } from './buyer-orders.use-cases';
import { ORDER_QUERIES, type OrderQueries } from './order-queries.port';

/** The Gateway has checked `order.read`. */
@Injectable()
export class StaffOrdersUseCases {
  constructor(
    private readonly orders: OrderViews,
    @Inject(ORDER_QUERIES) private readonly queries: OrderQueries,
  ) {}

  async list({
    pagination: { page, limit },
    status,
    search,
    waiting,
  }: OrderStaffListRequest): Promise<PaginatedGrpcResult<OrderListItem>> {
    const text = search?.trim();
    if (
      (status && !ORDER_STATUSES.includes(status)) ||
      (waiting && !ORDER_WAITS.includes(waiting)) ||
      (text && text.length > ORDER_LIMITS.SEARCH_LENGTH)
    ) {
      throw new BadRequestException('Invalid filter');
    }
    const { items, total } = await this.queries.list(
      {
        status: status || undefined,
        waiting: waiting || undefined,
        search: text || undefined,
      },
      getPaginationOffset(page, limit),
    );
    return {
      data: items.map((order) => ({
        ...toListItem(order),
        recipientName: order.recipientName,
        recipientPhone: order.recipientPhone,
        waitingForStock: order.waitingForStock,
        waitingForFingerprint: order.waitingForFingerprint,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  stageCounts(): Promise<OrderStageCounts> {
    return this.queries.stageCounts();
  }

  actionCounts(): Promise<OrderActionCounts> {
    return this.queries.actionCounts();
  }

  async get({ orderId }: OrderStaffRequest): Promise<OrderDetail> {
    return this.orders.detail(await this.orders.require(orderId), true);
  }

  async events({
    orderId,
  }: OrderStaffRequest): Promise<OrderEventListResponse> {
    const { id } = await this.orders.require(orderId);
    const events = await this.queries.events(id);
    return {
      items: events.map((event) => ({
        eventId: event.id,
        action: event.action,
        at: event.at.toISOString(),
        actor: event.actor && { ...event.actor },
        changesJson: event.changes ? JSON.stringify(event.changes) : undefined,
      })),
    };
  }
}

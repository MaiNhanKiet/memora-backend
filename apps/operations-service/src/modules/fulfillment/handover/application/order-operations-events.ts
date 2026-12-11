import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  ListOrderOperationsEventsRequest,
  ListOrderOperationsEventsResponse,
  OrderOperationsEvent,
} from '@app/contracts';

/** order-list-actions: the Operations milestones of one order, from records that exist. */
export interface OrderOperationsEventsReader {
  read(orderId: string): Promise<OrderOperationsEvent[]>;
}

export const ORDER_OPERATIONS_EVENTS = Symbol('ORDER_OPERATIONS_EVENTS');

@Injectable()
export class ListOrderOperationsEventsUseCase {
  constructor(
    @Inject(ORDER_OPERATIONS_EVENTS)
    private readonly reader: OrderOperationsEventsReader,
  ) {}

  /** Internal (Gateway, staff order history). An unknown order simply has no events. */
  async execute(
    request: ListOrderOperationsEventsRequest,
  ): Promise<ListOrderOperationsEventsResponse> {
    if (!isUUID(request.orderId))
      throw new BadRequestException('Invalid order id');
    const events = await this.reader.read(request.orderId.toLowerCase());
    return { events: events.sort((a, b) => a.at.localeCompare(b.at)) };
  }
}

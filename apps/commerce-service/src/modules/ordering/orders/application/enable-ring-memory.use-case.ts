import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  ORDER_REASONS,
  type OrderRing,
  type OrderRingRequest,
} from '@app/contracts';
import { requireBuyer } from '../../../shared/buyer';
import { RingMemories } from '../../../shared/experience-grpc/ring-memories';
import { refusal } from '../../shared/application/order-errors';
import { BuyerOrdersUseCases } from './buyer-orders.use-cases';
import { OrderViews } from '../../shared/application/order-views';
import {
  RING_MEMORY_REPOSITORY,
  type RingMemoryRepository,
} from './ring-memory.repository';

/** A Digital Memory for a ring that was ordered without one. It costs nothing and is never turned off. */
@Injectable()
export class EnableRingMemoryUseCase {
  constructor(
    private readonly orders: OrderViews,
    private readonly buyer: BuyerOrdersUseCases,
    @Inject(RING_MEMORY_REPOSITORY)
    private readonly rings: RingMemoryRepository,
    private readonly memories: RingMemories,
  ) {}

  async run(request: OrderRingRequest, now = new Date()): Promise<OrderRing> {
    const { customerId, isGuest } = requireBuyer(request.actor);
    // A memory is opened with an account (MEM-09).
    if (isGuest) throw new ForbiddenException(ORDER_REASONS.CUSTOMER_ONLY);
    const { id: orderId } = await this.orders.require(
      request.orderId,
      customerId,
    );
    if (!isUUID(request.ringItemId)) {
      throw refusal(ORDER_REASONS.RING_NOT_FOUND);
    }
    const refused = await this.rings.enable({
      orderId,
      ringItemId: request.ringItemId.toLowerCase(),
      actorUserId: customerId,
      now,
    });
    if (refused) throw refusal(refused);
    // Waited for, so that the customer finds the memory right after. While Experience is away it comes later.
    await this.memories.follow(orderId);
    return this.buyer.ring(request);
  }
}

import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CancelOrderRequest, CancelOrderResponse } from '@app/contracts';
import { assertOrderCancellable } from './ordering-state';
import {
  ORDERING_REPOSITORY,
  type OrderingRepository,
} from './ordering.repository';
import {
  resolveOrderingActorId,
  validateOrderingActor,
} from './ordering.validation';

@Injectable()
export class CancelOrderUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(request: CancelOrderRequest): Promise<CancelOrderResponse> {
    const actor = validateOrderingActor(request.actor);
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);

    const order = await this.repository.findOrderById(
      request.orderId,
      actorId,
      guestSessionId,
    );
    if (!order) {
      throw new NotFoundException(`Order ${request.orderId} not found`);
    }

    assertOrderCancellable(order.status);

    // The repository records ORDER_CANCELLED in the outbox in the same transaction.
    const updated = await this.repository.cancelOrder(
      request.orderId,
      request.reason,
    );

    return {
      orderId: updated.id,
      status: updated.status,
      cancelledAt: (updated.cancelledAt ?? new Date()).toISOString(),
      cancellationReason: updated.cancellationReason,
    };
  }
}

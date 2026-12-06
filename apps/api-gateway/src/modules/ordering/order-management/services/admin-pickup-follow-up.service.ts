import { Injectable, Logger } from '@nestjs/common';
import type {
  DeliveryFollowUp,
  PickupFollowUp,
  VerifiedActor,
} from '@app/contracts';
import { PickupHandoverGrpcClient } from '../../../fulfillment/clients/pickup-handover-grpc.client';

@Injectable()
export class AdminPickupFollowUpService {
  private readonly logger = new Logger(AdminPickupFollowUpService.name);
  constructor(private readonly pickup: PickupHandoverGrpcClient) {}

  async forOrders(
    orders: { id: string; status: string; fulfillmentMode?: string }[],
  ) {
    const ids = orders
      .filter(
        (order) =>
          order.status === 'READY_FOR_HANDOVER' &&
          order.fulfillmentMode === 'PICKUP',
      )
      .map(({ id }) => id);
    if (!ids.length) return new Map<string, PickupFollowUp>();
    try {
      const { items } = await this.pickup.listFollowUps(ids);
      return new Map((items ?? []).map((item) => [item.orderId, item]));
    } catch (error: unknown) {
      this.logger.warn('Pickup follow-up status unavailable', {
        errorType: error instanceof Error ? error.name : 'unknown',
      });
      return new Map<string, PickupFollowUp>();
    }
  }

  pendingDeliveries(actor: VerifiedActor) {
    return this.pickup.listDeliveryFollowUps({ actor, allPending: true });
  }

  async forDeliveryOrders(
    orders: { id: string; status: string; fulfillmentMode?: string }[],
    actor: VerifiedActor,
  ) {
    const orderIds = orders
      .filter(
        (order) =>
          order.status === 'READY_FOR_HANDOVER' &&
          order.fulfillmentMode === 'DELIVERY',
      )
      .map(({ id }) => id);
    if (!orderIds.length) return new Map<string, DeliveryFollowUp>();
    try {
      const items = await this.pickup.listDeliveryFollowUps({
        actor,
        orderIds,
      });
      return new Map(items.map((item) => [item.orderId, item]));
    } catch (error: unknown) {
      this.logger.warn('Delivery follow-up status unavailable', {
        errorType: error instanceof Error ? error.name : 'unknown',
      });
      return new Map<string, DeliveryFollowUp>();
    }
  }
}

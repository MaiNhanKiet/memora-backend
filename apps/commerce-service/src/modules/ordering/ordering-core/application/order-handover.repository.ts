import type {
  GetOrderDeliveryContextResponse,
  GetPickupOrderContextResponse,
  GetSoldRingEntitlementContextRequest,
  GetSoldRingEntitlementContextResponse,
  PickupOrderRingVersion,
} from '@app/contracts';

export const ORDER_HANDOVER_REPOSITORY = Symbol('ORDER_HANDOVER_REPOSITORY');

export interface OrderHandoverRepository {
  switchDeliveryToPickup(orderId: string): Promise<string>;
  getContext(orderId: string): Promise<GetPickupOrderContextResponse>;
  getDeliveryContext(orderId: string): Promise<GetOrderDeliveryContextResponse>;
  getSoldRingEntitlements(
    request: GetSoldRingEntitlementContextRequest,
  ): Promise<GetSoldRingEntitlementContextResponse>;
  markReady(
    orderId: string,
    finalConfirmationId: string,
    items: readonly PickupOrderRingVersion[],
  ): Promise<string>;
  complete(
    orderId: string,
    finalConfirmationId: string,
    items: readonly PickupOrderRingVersion[],
    completedAt: Date,
    fulfillmentMode: 'PICKUP' | 'DELIVERY',
  ): Promise<string>;
}

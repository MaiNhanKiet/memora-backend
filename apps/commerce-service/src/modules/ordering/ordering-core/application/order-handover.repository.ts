import type {
  DeliveryPickupFallbackReason,
  GetOrderDeliveryContextResponse,
  GetPickupOrderContextResponse,
  GetSoldRingEntitlementContextRequest,
  GetSoldRingEntitlementContextResponse,
  PickupOrderRingVersion,
} from '@app/contracts';

export const ORDER_HANDOVER_REPOSITORY = Symbol('ORDER_HANDOVER_REPOSITORY');

export interface HandoverStatusVersion {
  status: string;
  updatedAt: string;
}

export interface OrderHandoverRepository {
  readStatusVersion(orderId: string): Promise<HandoverStatusVersion>;
  beginRecovery(
    orderId: string,
    confirmationId: string,
    version: HandoverStatusVersion,
  ): Promise<string>;
  /** B1: the first switch records the original mode, time and `reason`; a replay never overwrites them. */
  switchDeliveryToPickup(
    orderId: string,
    reason: DeliveryPickupFallbackReason,
  ): Promise<string>;
  getContext(orderId: string): Promise<GetPickupOrderContextResponse>;
  /** D-GAP-02: order numbers of the ids that exist. */
  getOrderNumbers(
    orderIds: readonly string[],
  ): Promise<{ orderId: string; orderNo: string }[]>;
  getDeliveryContext(orderId: string): Promise<GetOrderDeliveryContextResponse>;
  getSoldRingEntitlements(
    request: GetSoldRingEntitlementContextRequest,
  ): Promise<GetSoldRingEntitlementContextResponse>;
  markReady(
    orderId: string,
    finalConfirmationId: string,
    items: readonly PickupOrderRingVersion[],
    version: HandoverStatusVersion,
  ): Promise<string>;
  complete(
    orderId: string,
    finalConfirmationId: string,
    items: readonly PickupOrderRingVersion[],
    completedAt: Date,
    fulfillmentMode: 'PICKUP' | 'DELIVERY',
  ): Promise<string>;
}

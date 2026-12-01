import type {
  GetPickupOrderContextResponse,
  PickupOrderRingVersion,
} from '@app/contracts';

export const ORDER_HANDOVER_REPOSITORY = Symbol('ORDER_HANDOVER_REPOSITORY');

export interface OrderHandoverRepository {
  getContext(orderId: string): Promise<GetPickupOrderContextResponse>;
  markReady(
    orderId: string,
    finalConfirmationId: string,
    items: readonly PickupOrderRingVersion[],
  ): Promise<string>;
  complete(
    orderId: string,
    finalConfirmationId: string,
    items: readonly PickupOrderRingVersion[],
  ): Promise<string>;
}

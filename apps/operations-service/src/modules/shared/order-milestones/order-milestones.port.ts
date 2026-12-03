rimport type {
  CompleteOrderAfterHandoverRequest,
  GetOrderDeliveryContextRequest,
  GetOrderDeliveryContextResponse,
  GetOrderProductionContextResponse,
  GetPickupOrderContextResponse,
  MarkOrderProductionStartedRequest,
  MarkOrderReadyForHandoverRequest,
  OrderHandoverTransitionResponse,
} from '@app/contracts';

/**
 * Order facts and milestone transitions owned by Commerce, as production, fulfillment and
 * after-sales use them. Implementations map Commerce failures to Nest exceptions:
 * NotFoundException (unknown order), ConflictException (milestone conditions not met),
 * ServiceUnavailableException (Commerce unreachable).
 */
export interface OrderMilestones {
  /** Order, items and fulfillment facts for store pickup, rework and claims. */
  getContext(orderId: string): Promise<GetPickupOrderContextResponse>;
  getDeliveryContext(
    request: GetOrderDeliveryContextRequest,
  ): Promise<GetOrderDeliveryContextResponse>;
  getProductionContext(
    orderId: string,
  ): Promise<GetOrderProductionContextResponse>;
  /** Commerce re-checks the Work Order with Operations before moving the order. */
  markProductionStarted(
    request: MarkOrderProductionStartedRequest,
  ): Promise<OrderHandoverTransitionResponse>;
  markReady(
    request: MarkOrderReadyForHandoverRequest,
  ): Promise<OrderHandoverTransitionResponse>;
  complete(
    request: CompleteOrderAfterHandoverRequest,
  ): Promise<OrderHandoverTransitionResponse>;
}

export const ORDER_MILESTONES = Symbol('ORDER_MILESTONES');

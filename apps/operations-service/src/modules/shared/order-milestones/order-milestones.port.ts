import type {
  CheckDeliveryPaymentCutoffRequest,
  CheckDeliveryPaymentCutoffResponse,
  SwitchReturnedDeliveryToPickupRequest,
  CompleteOrderAfterHandoverRequest,
  GetOrderDeliveryContextRequest,
  GetOrderDeliveryContextResponse,
  GetOrderProductionContextResponse,
  GetPickupOrderContextResponse,
  GetClaimFinanceStatusResponse,
  GetSoldRingEntitlementContextRequest,
  GetSoldRingEntitlementContextResponse,
  MarkOrderProductionStartedRequest,
  BeginHandoverRecoveryRequest,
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
  switchReturnedDeliveryToPickup(
    request: SwitchReturnedDeliveryToPickupRequest,
  ): Promise<OrderHandoverTransitionResponse>;
  /** Order, items and fulfillment facts for store pickup, rework and claims. */
  getContext(orderId: string): Promise<GetPickupOrderContextResponse>;
  /** D-GAP-02: business order numbers by order id (at most 200 per call). */
  getOrderNumbers(orderIds: readonly string[]): Promise<Map<string, string>>;
  checkDeliveryPaymentCutoff(
    request: CheckDeliveryPaymentCutoffRequest,
  ): Promise<CheckDeliveryPaymentCutoffResponse>;
  getDeliveryContext(
    request: GetOrderDeliveryContextRequest,
  ): Promise<GetOrderDeliveryContextResponse>;
  getClaimFinanceStatus(
    claimId: string,
  ): Promise<GetClaimFinanceStatusResponse>;
  getSoldRingEntitlements(
    request: GetSoldRingEntitlementContextRequest,
  ): Promise<GetSoldRingEntitlementContextResponse>;
  getProductionContext(
    orderId: string,
  ): Promise<GetOrderProductionContextResponse>;
  /** Commerce re-checks the Work Order with Operations before moving the order. */
  markProductionStarted(
    request: MarkOrderProductionStartedRequest,
  ): Promise<OrderHandoverTransitionResponse>;
  beginRecovery(
    request: BeginHandoverRecoveryRequest,
  ): Promise<OrderHandoverTransitionResponse>;
  markReady(
    request: MarkOrderReadyForHandoverRequest,
  ): Promise<OrderHandoverTransitionResponse>;
  complete(
    request: CompleteOrderAfterHandoverRequest,
  ): Promise<OrderHandoverTransitionResponse>;
}

export const ORDER_MILESTONES = Symbol('ORDER_MILESTONES');

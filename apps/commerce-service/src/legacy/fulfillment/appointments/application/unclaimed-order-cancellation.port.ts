import type {
  CancelUnclaimedOrderRequest,
  OrderCancellationSummary,
} from '@app/contracts';

export const UNCLAIMED_ORDER_CANCELLATION = Symbol(
  'UNCLAIMED_ORDER_CANCELLATION',
);

/**
 * Commerce cancels an unclaimed order through its post-Lock cancellation logic. Idempotent per
 * request id. Failures surface as Nest exceptions; Commerce error codes (for example
 * ORDER_FULLY_PAID) are kept in the message.
 */
export interface UnclaimedOrderCancellation {
  cancel(
    request: CancelUnclaimedOrderRequest,
  ): Promise<OrderCancellationSummary>;
}

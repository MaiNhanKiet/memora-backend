import type { RedeliveryReason } from '@app/contracts';

/** Pricing rules (Kiệt, 2026-12-11): the REDELIVERY_FEE rule in force for one reason. */
export interface RedeliveryFee {
  readonly reason: RedeliveryReason;
  readonly amount: number;
  readonly pricingRuleId: string;
}

/**
 * Commerce owns pricing rules. Implementations map a missing rule to ConflictException
 * (PRICING_RULE_MISSING:REDELIVERY_FEE:<reason>) and an unreachable Commerce to
 * ServiceUnavailableException.
 */
export interface RedeliveryFees {
  feeFor(reason: RedeliveryReason): Promise<RedeliveryFee>;
}

export const REDELIVERY_FEES = Symbol('REDELIVERY_FEES');

/**
 * The reason a redelivery decision is priced by, as the repository records it in
 * deliveries.adjustment_reason: a confirmed MEMORA fault, else the customer-fault answer.
 */
export function redeliveryReasonOf(request: {
  readonly customerAtFault: boolean;
  readonly confirmMemoraFault?: boolean;
}): RedeliveryReason {
  if (request.confirmMemoraFault === true) return 'MEMORA_FAULT';
  return request.customerAtFault ? 'CUSTOMER_AT_FAULT' : 'NO_CUSTOMER_FAULT';
}

import { Inject, Injectable } from '@nestjs/common';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import type { ClaimSlaQuotes } from '../application/claim-sla.ports';

/**
 * The service quote lives in Commerce. GetClaimFinanceStatus reports the current non-draft SERVICE
 * quote of the claim and the paid-maintenance decision it was issued for.
 */
@Injectable()
export class CommerceClaimSlaQuotes implements ClaimSlaQuotes {
  constructor(
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
  ) {}

  async isQuoteIssued(
    claimId: string,
    decisionEventId: string,
  ): Promise<boolean> {
    const finance = await this.orders.getClaimFinanceStatus(claimId);
    return (
      finance.quoteId !== undefined &&
      finance.decisionEventId === decisionEventId
    );
  }
}

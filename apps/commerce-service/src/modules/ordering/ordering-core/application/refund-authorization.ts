import { ConflictException } from '@nestjs/common';
import type { RefundTarget } from './claim-finance.repository';
import type { OperationsClaimAccess } from './operations-claim-access.port';

/**
 * A claim refund may be settled (manual transfer or PayOS payout) only after the claim approved
 * it: a service refund must be the one the Manager approved on the claim, a ring refund needs a
 * verified physical return. An order cancellation refund was approved with the cancellation.
 */
export async function requireRefundAuthorization(
  operations: Pick<
    OperationsClaimAccess,
    'getExecutionContext' | 'getReturnReceipt'
  >,
  target: RefundTarget,
  transactionId: string,
): Promise<void> {
  if (target.kind === 'ORDER_CANCELLATION') return;
  if (target.stage === 'SERVICE_FEE') {
    const claim = await operations.getExecutionContext(target.claimId);
    if (claim.approvedServiceRefundId !== transactionId)
      throw new ConflictException(
        'A manager must approve this service refund on the claim first',
      );
    return;
  }
  const receipt = await operations.getReturnReceipt(target.claimId);
  if (!receipt.eligible)
    throw new ConflictException('Verified physical return is required');
}

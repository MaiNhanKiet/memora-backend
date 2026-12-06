import { Injectable } from '@nestjs/common';
import type { GetReturnReceiptForRefundResponse } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { ClaimAccessRepository } from '../application/claim-access.repository';

/**
 * What AFTER-023 and the refund receipt contract (GetReturnReceiptForRefund) both read, so
 * the two cannot drift apart.
 */
export const RETURN_RECEIPT_SELECT = {
  order_id: true,
  ring_item_id: true,
  claim_events: {
    where: {
      decision_code: 'RETURN_APPROVED',
      actor_user_id: { not: null },
    },
    orderBy: { occurred_at: 'desc' },
    take: 1,
    select: { occurred_at: true },
  },
  chain_of_custody_events: {
    where: {
      event_type: 'RETURN_RECEIVED',
      received_by_user_id: { not: null },
      evidence_asset_id: { not: null },
      condition_note: { not: null },
    },
    orderBy: { handoff_at: 'desc' },
    select: {
      id: true,
      ring_item_id: true,
      handoff_at: true,
      condition_note: true,
    },
  },
} satisfies Prisma.claimsSelect;

type ReturnReceiptClaim = Prisma.claimsGetPayload<{
  select: typeof RETURN_RECEIPT_SELECT;
}>;

/** The RETURN_RECEIVED custody event recorded after the RETURN_APPROVED event, or undefined. */
export function findValidReturnReceipt(claim: ReturnReceiptClaim) {
  const approval = claim.claim_events[0];
  if (!approval) return undefined;
  return claim.chain_of_custody_events.find(
    (event) =>
      event.ring_item_id === claim.ring_item_id &&
      event.handoff_at >= approval.occurred_at &&
      Boolean(event.condition_note?.trim()),
  );
}

@Injectable()
export class PrismaClaimAccessRepository implements ClaimAccessRepository {
  constructor(private readonly prisma: PrismaService) {}

  findRequesterClaim(claimId: string, customerIdentityId: string) {
    return this.prisma.claims.findFirst({
      where: {
        id: claimId,
        requester_customer_identity_id: customerIdentityId,
      },
      select: { status: true },
    });
  }

  async findReturnReceipt(
    claimId: string,
  ): Promise<GetReturnReceiptForRefundResponse> {
    // The Operations authorization milestone attests to intake and inspection.
    const claim = await this.prisma.claims.findFirst({
      where: {
        id: claimId,
        status: 'RESOLUTION_IN_PROGRESS',
        processing_status: { in: ['REFUND_AUTHORIZED', 'REFUND_PENDING'] },
      },
      select: RETURN_RECEIPT_SELECT,
    });
    const receipt = claim ? findValidReturnReceipt(claim) : undefined;
    if (!claim || !receipt) return { eligible: false };
    const used = await this.prisma.claims.count({
      where: {
        ring_item_id: claim.ring_item_id,
        status: 'CLOSED',
        maintenance_plan_id: { not: null },
      },
    });
    return {
      eligible: true,
      orderId: claim.order_id,
      ringItemId: claim.ring_item_id,
      maintenancePlanUsed: used > 0,
      receiptId: receipt.id,
    };
  }
}

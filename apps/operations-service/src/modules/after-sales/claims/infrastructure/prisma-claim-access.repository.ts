import { Injectable } from '@nestjs/common';
import type { GetReturnReceiptForRefundResponse } from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { ClaimAccessRepository } from '../application/claim-access.repository';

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
      select: {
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
            evidence_asset_id: true,
            condition_note: true,
          },
        },
      },
    });
    const approval = claim?.claim_events[0];
    if (!claim || !approval) return { eligible: false };
    const receipt = claim.chain_of_custody_events.find(
      (event) =>
        event.ring_item_id === claim.ring_item_id &&
        event.handoff_at >= approval.occurred_at &&
        Boolean(event.condition_note?.trim()),
    );
    if (!receipt) return { eligible: false };
    const evidence = await this.prisma.claim_events.findFirst({
      where: {
        claim_id: claimId,
        decision_code: 'RETURN_RECEIVED',
        metadata_json: {
          path: ['document', 'assetId'],
          equals: receipt.evidence_asset_id ?? '',
        },
      },
      select: { id: true },
    });
    if (!evidence) return { eligible: false };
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

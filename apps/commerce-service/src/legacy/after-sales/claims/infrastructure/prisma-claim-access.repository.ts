import { Injectable } from '@nestjs/common';
import type { GetReturnReceiptForRefundResponse } from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { ClaimAccessRepository } from '../application/claim-access.repository';
import { TERMINAL_CLAIM_STATUSES } from '../domain/claim-policy';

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
  constructor(private readonly prisma: LegacyPrismaService) {}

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
        OR: [
          {
            status: 'RESOLUTION_IN_PROGRESS',
            processing_status: { in: ['REFUND_AUTHORIZED', 'REFUND_PENDING'] },
          },
          {
            claim_type: 'RETURN',
            status: 'CLOSED',
            processing_status: 'REFUND_COMPLETED',
          },
        ],
      },
      select: { ...RETURN_RECEIPT_SELECT, status: true, closed_at: true },
    });
    const receipt = claim ? findValidReturnReceipt(claim) : undefined;
    if (!claim || !receipt) return { eligible: false };
    if (claim.status === 'CLOSED') {
      if (!claim.closed_at) return { eligible: false };
      const [authorization, close] = await Promise.all([
        this.prisma.claim_events.findFirst({
          where: {
            claim_id: claimId,
            event_type: 'RESOLUTION',
            decision_code: 'REFUND_AUTHORIZED',
            actor_user_id: { not: null },
            occurred_at: { gte: receipt.handoff_at, lte: claim.closed_at },
          },
          select: { id: true },
        }),
        this.prisma.claim_events.findFirst({
          where: {
            claim_id: claimId,
            event_type: 'STATUS_CHANGED',
            to_status: 'CLOSED',
            actor_user_id: { not: null },
            occurred_at: claim.closed_at,
          },
          select: { metadata_json: true },
        }),
      ]);
      const details = close?.metadata_json;
      if (
        !authorization ||
        !details ||
        typeof details !== 'object' ||
        Array.isArray(details) ||
        typeof details.refundTransactionRef !== 'string' ||
        !details.refundTransactionRef.trim()
      )
        return { eligible: false };
    }
    const [used, reserved] = await Promise.all([
      this.prisma.claims.count({
        where: {
          ring_item_id: claim.ring_item_id,
          status: 'CLOSED',
          maintenance_plan_id: { not: null },
        },
      }),
      // C3: an approved plan maintenance that is not closed yet holds a use of the plan.
      this.prisma.claims.count({
        where: {
          ring_item_id: claim.ring_item_id,
          id: { not: claimId },
          status: { notIn: [...TERMINAL_CLAIM_STATUSES] },
          maintenance_plan_id: { not: null },
        },
      }),
    ]);
    return {
      eligible: true,
      orderId: claim.order_id,
      ringItemId: claim.ring_item_id,
      maintenancePlanUsed: used > 0,
      maintenancePlanReserved: reserved > 0,
      receiptId: receipt.id,
    };
  }
}

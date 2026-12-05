import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  ClaimHandbackRepository,
  ClaimHandbackSession,
} from '../application/claim-handback.repository';
import { PICKUP_VERIFICATION_MS } from '../application/pickup-handover.repository';

const TYPE = 'AFTER_SALES_RETURN';
const selection = {
  id: true,
  order_id: true,
  claim_id: true,
  qr_nonce: true,
  token_hash: true,
  expires_at: true,
  status: true,
  verified_at: true,
  verified_by_user_id: true,
} satisfies Prisma.handover_sessionsSelect;

function sessionRecord(
  row: Prisma.handover_sessionsGetPayload<{ select: typeof selection }>,
): ClaimHandbackSession {
  if (!row.claim_id) throw new NotFoundException('Claim handback not found');
  return {
    id: row.id,
    claimId: row.claim_id,
    orderId: row.order_id,
    nonce: row.qr_nonce,
    expiresAt: row.expires_at,
    status: row.status,
    tokenHash: row.token_hash,
    verifiedAt: row.verified_at ?? undefined,
  };
}

@Injectable()
export class PrismaClaimHandbackRepository implements ClaimHandbackRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(id: string) {
    const row = await this.prisma.handover_sessions.findFirst({
      where: { id, handover_type: TYPE },
      select: selection,
    });
    if (!row) throw new NotFoundException('Claim handback not found');
    return sessionRecord(row);
  }

  create(
    session: ClaimHandbackSession,
    recipientName: string,
    previousId?: string,
    reason?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.ready(tx, session.claimId);
      const prior = await tx.handover_sessions.findFirst({
        where: {
          claim_id: session.claimId,
          handover_type: TYPE,
          status: { in: ['CREATED', 'VERIFIED', 'COMPLETED'] },
        },
        orderBy: { created_at: 'desc' },
        select: selection,
      });
      if (
        prior?.status === 'COMPLETED' ||
        (prior?.id !== previousId && previousId)
      )
        throw new ConflictException('Claim session changed');
      if (prior && !previousId && prior.expires_at > new Date())
        return sessionRecord(prior);
      if (prior)
        await tx.handover_sessions.update({
          where: { id: prior.id },
          data: {
            status: previousId ? 'CANCELLED' : 'EXPIRED',
            override_reason: reason,
          },
        });
      return sessionRecord(
        await tx.handover_sessions.create({
          data: {
            id: session.id,
            order_id: session.orderId,
            claim_id: session.claimId,
            handover_type: TYPE,
            recipient_name: recipientName,
            token_hash: session.tokenHash,
            qr_nonce: session.nonce,
            expires_at: session.expiresAt,
          },
          select: selection,
        }),
      );
    });
  }

  verify(session: ClaimHandbackSession, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.ready(tx, session.claimId);
      const now = new Date();
      const result = await tx.handover_sessions.updateMany({
        where: {
          id: session.id,
          claim_id: session.claimId,
          handover_type: TYPE,
          status: 'CREATED',
          expires_at: { gt: now },
          token_hash: session.tokenHash,
        },
        data: {
          status: 'VERIFIED',
          verified_via: 'QR',
          verified_at: now,
          verified_by_user_id: userId,
        },
      });
      if (result.count !== 1)
        throw new ConflictException(
          'Claim QR is expired or has already been used',
        );
      return sessionRecord(
        await tx.handover_sessions.findUniqueOrThrow({
          where: { id: session.id },
          select: selection,
        }),
      );
    });
  }

  complete(
    session: ClaimHandbackSession,
    ringItemId: string,
    userId: string,
    notes?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const claim = await this.lockClaim(tx, session.claimId);
      const existing = await tx.handover_records.findUnique({
        where: { handover_session_id: session.id },
      });
      if (existing) {
        if (
          existing.claim_id !== claim.id ||
          existing.ring_item_id !== ringItemId
        )
          throw new ConflictException('Handback proof changed');
        return {
          handoverId: existing.id,
          completedAt: existing.completed_at.toISOString(),
          orderStatus: 'COMPLETED',
        };
      }
      const custody = await this.requireStore(tx, claim);
      const verified = await tx.handover_sessions.findFirst({
        where: {
          id: session.id,
          claim_id: claim.id,
          handover_type: TYPE,
          status: 'VERIFIED',
          verified_via: 'QR',
        },
      });
      const now = new Date();
      if (
        claim.ring_item_id !== ringItemId ||
        !verified?.verified_at ||
        verified.expires_at <= now ||
        verified.verified_by_user_id !== userId ||
        now.getTime() - verified.verified_at.getTime() > PICKUP_VERIFICATION_MS
      ) {
        throw new ConflictException(
          'A current verified QR is required for this ring and staff member',
        );
      }
      const proof = await tx.handover_records.create({
        data: {
          handover_session_id: session.id,
          order_id: claim.order_id,
          claim_id: claim.id,
          ring_item_id: ringItemId,
          handover_type: TYPE,
          handover_scope: 'RING_ITEM',
          verification_method: 'QR',
          verification_reference: session.id,
          recipient_reference: claim.requester_customer_identity_id,
          handover_actor_user_id: userId,
          completed_at: now,
          record_hash: createHash('sha256')
            .update(
              JSON.stringify([session.id, claim.id, ringItemId, userId, now]),
            )
            .digest('hex'),
        },
      });
      await tx.handover_sessions.update({
        where: { id: session.id },
        data: { status: 'COMPLETED' },
      });
      await tx.chain_of_custody_events.create({
        data: {
          claim_id: claim.id,
          ring_item_id: ringItemId,
          event_type: 'AFTER_SALES_HANDED_BACK',
          performed_by_user_id: userId,
          from_holder_type: 'STORE',
          from_holder_id: custody.to_holder_id,
          from_location: custody.to_location,
          to_holder_type: 'CUSTOMER',
          to_holder_id: claim.requester_customer_identity_id,
          condition_note: notes,
          handoff_at: now,
        },
      });
      await tx.claim_events.create({
        data: {
          claim_id: claim.id,
          event_type: 'RESOLUTION',
          decision_code: 'AFTER_SALES_HANDED_BACK',
          actor_user_id: userId,
          occurred_at: now,
          reason: notes,
          metadata_json: { handoverId: proof.id },
        },
      });
      return {
        handoverId: proof.id,
        completedAt: now.toISOString(),
        orderStatus: 'COMPLETED',
      };
    });
  }

  private async lockClaim(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM after_sales.claims WHERE id = ${id}::uuid FOR UPDATE`;
    const claim = await tx.claims.findUnique({ where: { id } });
    if (!claim) throw new NotFoundException('Claim not found');
    return claim;
  }

  private async ready(tx: Prisma.TransactionClient, id: string) {
    const claim = await this.lockClaim(tx, id);
    await this.requireStore(tx, claim);
  }

  private async requireStore(
    tx: Prisma.TransactionClient,
    claim: { id: string; status: string; processing_status: string | null },
  ) {
    const custody = await tx.chain_of_custody_events.findFirst({
      where: { claim_id: claim.id },
      orderBy: [{ handoff_at: 'desc' }, { id: 'desc' }],
    });
    const ready =
      claim.status === 'READY_FOR_RETURN' ||
      (claim.status === 'REJECTED' &&
        claim.processing_status === 'HAND_BACK_WITHOUT_SERVICE');
    if (!ready || custody?.to_holder_type !== 'STORE')
      throw new ConflictException('Claim is not ready for handback');
    return custody;
  }
}

import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type {
  handover_sessions,
  Prisma,
} from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { claimLockKey } from '../../../after-sales/claims/domain/claim-policy';
import type {
  ClaimHandbackContext,
  ClaimHandbackReceipt,
  ClaimHandbackRepository,
  ClaimHandbackSession,
} from '../application/claim-handback.repository';

import { PICKUP_VERIFICATION_MS } from '../application/pickup-handover.repository';

const TYPE = 'AFTER_SALES_RETURN';
const LATEST_CUSTODY = [
  { handoff_at: 'desc' },
  { created_at: 'desc' },
  { id: 'desc' },
] satisfies Prisma.chain_of_custody_eventsOrderByWithRelationInput[];

@Injectable()
export class PrismaClaimHandbackRepository implements ClaimHandbackRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async getContext(claimId: string): Promise<ClaimHandbackContext> {
    return this.readContext(this.prisma, claimId);
  }

  async findSession(sessionId: string): Promise<ClaimHandbackSession | null> {
    const row = await this.prisma.handover_sessions.findFirst({
      where: { id: sessionId, handover_type: TYPE, claim_id: { not: null } },
    });
    return row ? this.toSession(row) : null;
  }

  async findActiveSession(
    claimId: string,
  ): Promise<ClaimHandbackSession | null> {
    const row = await this.prisma.handover_sessions.findFirst({
      where: {
        claim_id: claimId,
        handover_type: TYPE,
        OR: [
          {
            status: 'VERIFIED',
            verified_at: { gt: new Date(Date.now() - PICKUP_VERIFICATION_MS) },
          },
          { status: 'CREATED', expires_at: { gt: new Date() } },
        ],
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    return row ? this.toSession(row) : null;
  }

  async findLatestSession(
    claimId: string,
  ): Promise<ClaimHandbackSession | null> {
    const row = await this.prisma.handover_sessions.findFirst({
      where: { claim_id: claimId, handover_type: TYPE },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    if (!row) return null;
    const record =
      row.status === 'COMPLETED'
        ? await this.prisma.handover_records.findFirst({
            where: { handover_session_id: row.id },
            select: { completed_at: true },
          })
        : null;
    return { ...this.toSession(row), completedAt: record?.completed_at };
  }

  create(
    session: ClaimHandbackSession,
    recipientName: string,
    staffUserId: string,
    assertReady: (context: ClaimHandbackContext) => void,
  ): Promise<ClaimHandbackSession> {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, session.claimId);
      const same = await tx.handover_sessions.findUnique({
        where: { id: session.id },
      });
      if (same) {
        if (
          same.claim_id !== session.claimId ||
          same.handover_type !== TYPE ||
          same.recipient_name !== recipientName
        ) {
          throw new ConflictException('REQUEST_ID_IN_USE');
        }
        return this.toSession(same);
      }
      const context = await this.readContext(tx, session.claimId);
      assertReady(context);
      const active = await tx.handover_sessions.findFirst({
        where: {
          claim_id: session.claimId,
          handover_type: TYPE,
          OR: [
            {
              status: 'VERIFIED',
              verified_at: {
                gt: new Date(Date.now() - PICKUP_VERIFICATION_MS),
              },
            },
            { status: 'CREATED', expires_at: { gt: new Date() } },
          ],
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      });
      if (active) return this.toSession(active);
      await tx.handover_sessions.updateMany({
        where: {
          claim_id: session.claimId,
          handover_type: TYPE,
          OR: [
            { status: 'CREATED' },
            {
              status: 'VERIFIED',
              verified_at: {
                lte: new Date(Date.now() - PICKUP_VERIFICATION_MS),
              },
            },
          ],
        },
        data: { status: 'EXPIRED' },
      });
      const row = await tx.handover_sessions.create({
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
      });
      await tx.claim_events.create({
        data: {
          claim_id: session.claimId,
          event_type: 'RESOLUTION',
          decision_code: 'HANDBACK_SESSION_CREATED',
          actor_user_id: staffUserId,
          metadata_json: { sessionId: row.id },
        },
      });
      return this.toSession(row);
    });
  }

  verify(
    session: ClaimHandbackSession,
    verifierId: string,
  ): Promise<ClaimHandbackSession> {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, session.claimId);
      const now = new Date();
      const changed = await tx.handover_sessions.updateMany({
        where: {
          id: session.id,
          claim_id: session.claimId,
          handover_type: TYPE,
          token_hash: session.tokenHash,
          status: 'CREATED',
          expires_at: { gt: now },
        },
        data: {
          status: 'VERIFIED',
          verified_via: 'QR',
          verified_by_user_id: verifierId,
          verified_at: now,
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException('Pickup QR is expired or already used');
      }
      return { ...session, status: 'VERIFIED', verifiedAt: now };
    });
  }

  complete(
    session: ClaimHandbackSession,
    actorId: string,
    notes: string | undefined,
    assertReady: (context: ClaimHandbackContext) => void,
  ): Promise<ClaimHandbackReceipt> {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, session.claimId);
      const current = await tx.handover_sessions.findFirst({
        where: {
          id: session.id,
          claim_id: session.claimId,
          handover_type: TYPE,
        },
      });
      if (!current) throw new NotFoundException('Pickup session not found');
      const existing = await tx.handover_records.findFirst({
        where: { claim_id: session.claimId, handover_type: TYPE },
        select: { id: true, handover_session_id: true, completed_at: true },
      });
      if (existing) {
        if (
          current.status !== 'COMPLETED' ||
          existing.handover_session_id !== current.id
        ) {
          throw new ConflictException(
            'Claim already has a different handback receipt',
          );
        }
        return { id: existing.id, completedAt: existing.completed_at };
      }
      if (
        current.status !== 'VERIFIED' ||
        current.verified_via !== 'QR' ||
        !current.verified_at ||
        !current.verified_by_user_id ||
        current.token_hash !== session.tokenHash
      ) {
        throw new ConflictException(
          'Verify the pickup recipient before completing handover',
        );
      }
      const completedAt = new Date();
      if (
        completedAt.getTime() - current.verified_at.getTime() >=
        PICKUP_VERIFICATION_MS
      ) {
        throw new ConflictException('Pickup verification expired');
      }
      const context = await this.readContext(tx, session.claimId);
      assertReady(context);
      const snapshot = {
        claimId: context.claimId,
        ringItemId: context.ringItemId,
        ...(notes ? { notes } : {}),
      };
      const recordHash = createHash('sha256')
        .update(
          JSON.stringify({
            sessionId: current.id,
            claimId: context.claimId,
            handoverType: TYPE,
            snapshot,
            verifierId: current.verified_by_user_id,
            verifiedAt: current.verified_at.toISOString(),
            actorId,
            completedAt: completedAt.toISOString(),
          }),
        )
        .digest('hex');
      const record = await tx.handover_records.create({
        data: {
          handover_session_id: current.id,
          order_id: context.orderId,
          claim_id: context.claimId,
          ring_item_id: context.ringItemId,
          handover_type: TYPE,
          handover_scope: 'RING_ITEM',
          verification_method: 'QR',
          verification_reference: current.id,
          handover_actor_user_id: actorId,
          record_hash: recordHash,
          completed_at: completedAt,
          handed_over_items_snapshot_json: snapshot,
        },
        select: { id: true, completed_at: true },
      });
      await tx.handover_sessions.update({
        where: { id: current.id },
        data: { status: 'COMPLETED' },
      });
      await tx.chain_of_custody_events.create({
        data: {
          claim_id: context.claimId,
          ring_item_id: context.ringItemId,
          event_type: 'RETURNED_TO_CUSTOMER',
          from_holder_type: 'STORE',
          to_holder_type: 'CUSTOMER',
          condition_note: notes ?? null,
          performed_by_user_id: actorId,
          handoff_at: completedAt,
        },
      });
      await tx.claim_events.create({
        data: {
          claim_id: context.claimId,
          event_type: 'RESOLUTION',
          decision_code: 'RING_RETURNED',
          actor_user_id: actorId,
          occurred_at: completedAt,
          metadata_json: {
            handoverRecordId: record.id,
            sessionId: current.id,
          },
        },
      });
      return { id: record.id, completedAt: record.completed_at };
    });
  }

  private async readContext(
    client: Prisma.TransactionClient | LegacyPrismaService,
    claimId: string,
  ): Promise<ClaimHandbackContext> {
    const claim = await client.claims.findUnique({
      where: { id: claimId },
      select: {
        id: true,
        order_id: true,
        ring_item_id: true,
        requester_customer_identity_id: true,
        status: true,
        chain_of_custody_events: {
          orderBy: LATEST_CUSTODY,
          take: 1,
          select: { to_holder_type: true },
        },
      },
    });
    if (!claim) throw new NotFoundException('Claim not found');
    return {
      claimId: claim.id,
      orderId: claim.order_id,
      ringItemId: claim.ring_item_id,
      requesterIdentityId: claim.requester_customer_identity_id,
      status: claim.status,
      latestHolderType: claim.chain_of_custody_events[0]?.to_holder_type,
    };
  }

  private lock(tx: Prisma.TransactionClient, claimId: string) {
    return tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${claimLockKey(claimId)}::text, 0))`;
  }

  private toSession(row: handover_sessions): ClaimHandbackSession {
    return {
      id: row.id,
      claimId: row.claim_id ?? '',
      orderId: row.order_id,
      status:
        row.status === 'CREATED' && row.expires_at <= new Date()
          ? 'EXPIRED'
          : row.status,
      expiresAt: row.expires_at,
      nonce: row.qr_nonce,
      tokenHash: row.token_hash,
      verifiedAt: row.verified_at ?? undefined,
    };
  }
}

import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  isPickupSessionReplaceable,
  PICKUP_VERIFICATION_MS,
} from '../application/pickup-handover.repository';
import type { PickupOrderRingVersion } from '@app/contracts';
import type {
  handover_sessions,
  Prisma,
} from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  PickupHandoverRepository,
  PickupQrOtpReissue,
  PickupReceipt,
  PickupSession,
  PickupSessionHistory,
} from '../application/pickup-handover.repository';

import {
  activeHandoverRecovery,
  requireHandoverUnblocked,
} from './handover-recovery-events';

const TYPE = 'SALE_PICKUP';
const SESSION_HISTORY_LIMIT = 50;
const pickupSession = { handover_type: TYPE, claim_id: null } as const;
const pickupRecord = {
  ...pickupSession,
  handover_scope: 'ORDER',
  ring_item_id: null,
} as const;

@Injectable()
export class PrismaPickupHandoverRepository implements PickupHandoverRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  create(
    session: PickupSession,
    recipientName: string,
    expectedSessionId?: string,
    reason?: string,
    otpReissue?: PickupQrOtpReissue,
  ): Promise<PickupSession> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, session.orderId);
      if (
        await tx.handover_records.findFirst({
          where: { ...pickupRecord, order_id: session.orderId },
          select: { id: true },
        })
      ) {
        throw new ConflictException('Order has already been handed over');
      }
      await requireHandoverUnblocked(tx, session.orderId);
      await this.assertCurrentAppointment(tx, session);
      const existing = await this.findActive(tx, session.orderId);
      if (expectedSessionId && existing?.id !== expectedSessionId)
        throw new ConflictException('Pickup session changed');
      // A session the Store just scanned must not be cancelled by a customer
      // QR reissue; only CREATED or expired sessions are reissuable.
      if (
        expectedSessionId &&
        existing &&
        !isPickupSessionReplaceable(
          this.toSession(existing),
          existing.id,
          false,
        )
      )
        throw new ConflictException('SESSION_ALREADY_VERIFIED');
      if (
        !expectedSessionId &&
        existing &&
        existing.appointment_id === session.appointmentId
      ) {
        const current = this.toSession(existing);
        if (current.status !== 'EXPIRED') return current;
        throw new ConflictException(
          'Reissue the expired pickup QR using its session ID',
        );
      }
      await tx.handover_sessions.updateMany({
        where: {
          ...pickupSession,
          order_id: session.orderId,
          status: { in: ['CREATED', 'VERIFIED'] },
        },
        data: { status: 'CANCELLED' },
      });
      const row = await tx.handover_sessions.create({
        data: {
          id: session.id,
          order_id: session.orderId,
          handover_type: TYPE,
          appointment_id: session.appointmentId,
          recipient_name: recipientName,
          token_hash: session.tokenHash,
          qr_nonce: session.nonce,
          expires_at: session.expiresAt,
        },
      });
      if (expectedSessionId)
        await tx.fulfillment_events.create({
          data: {
            order_id: session.orderId,
            appointment_id: session.appointmentId,
            event_type: 'PICKUP_QR_REISSUED',
            dedupe_key: 'pickup:qr:' + row.id,
            payload_json: {
              previousSessionId: expectedSessionId,
              reason: reason ?? null,
              ...(otpReissue && {
                requestId: otpReissue.requestId,
                challengeId: otpReissue.challengeId,
                sessionId: row.id,
              }),
            },
          },
        });
      return this.toSession(row);
    });
  }

  async findReissued(
    orderId: string,
    requestId: string,
    expectedSessionId: string,
    challengeId: string,
  ): Promise<PickupSession | undefined> {
    const prior = await this.prisma.fulfillment_events.findFirst({
      where: {
        order_id: orderId,
        event_type: 'PICKUP_QR_REISSUED',
        payload_json: { path: ['requestId'], equals: requestId },
      },
    });
    if (!prior) return undefined;
    const payload = prior.payload_json;
    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      payload.previousSessionId !== expectedSessionId ||
      payload.challengeId !== challengeId ||
      typeof payload.sessionId !== 'string'
    )
      throw new ConflictException(
        'The same QR reissue request has different data',
      );
    const current = await this.prisma.handover_sessions.findFirst({
      where: { ...pickupSession, id: payload.sessionId, order_id: orderId },
    });
    if (!current)
      throw new ConflictException('The pickup QR has changed again');
    return this.toSession(current);
  }

  async getSession(sessionId: string): Promise<PickupSession> {
    const row = await this.prisma.handover_sessions.findFirst({
      where: { ...pickupSession, id: sessionId },
    });
    if (!row) throw new NotFoundException('Pickup session not found');
    return this.toSession(row);
  }

  async listSessionHistory(orderId: string): Promise<PickupSessionHistory> {
    const [rows, active, receipts] = await Promise.all([
      this.prisma.handover_sessions.findMany({
        where: { ...pickupSession, order_id: orderId },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: SESSION_HISTORY_LIMIT,
      }),
      this.findActive(this.prisma, orderId),
      this.prisma.handover_records.findMany({
        where: { ...pickupRecord, order_id: orderId },
        select: { handover_session_id: true, completed_at: true },
      }),
    ]);
    const completedAt = new Map(
      receipts.map((row) => [row.handover_session_id, row.completed_at]),
    );
    return {
      items: rows.map((row) => ({
        session: this.toSession(row),
        createdAt: row.created_at,
        completedAt: completedAt.get(row.id),
      })),
      currentSessionId: active?.id,
      handedOver: receipts.length > 0,
    };
  }

  async getSessionReceipt(sessionId: string) {
    const record = await this.prisma.handover_records.findFirst({
      where: { ...pickupRecord, handover_session_id: sessionId },
      select: { id: true, completed_at: true },
    });
    return record
      ? { id: record.id, completedAt: record.completed_at }
      : undefined;
  }

  async isRecoveryPending(orderId: string) {
    return Boolean(await activeHandoverRecovery(this.prisma, orderId));
  }

  getOrderProgress(orderId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const receipt = await tx.handover_records.findFirst({
        where: { ...pickupRecord, order_id: orderId },
        select: { id: true, completed_at: true },
      });
      if (receipt)
        return {
          receipt: { id: receipt.id, completedAt: receipt.completed_at },
        };
      const session = await this.findActive(tx, orderId);
      return session ? { session: this.toSession(session) } : {};
    });
  }

  async verify(
    session: PickupSession,
    verifierId: string,
  ): Promise<PickupSession> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, session.orderId);
      await this.assertCurrentAppointment(tx, session);
      const now = new Date();
      const changed = await tx.handover_sessions.updateMany({
        where: {
          ...pickupSession,
          id: session.id,
          order_id: session.orderId,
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
      if (changed.count !== 1)
        throw new ConflictException('Pickup QR is expired or already used');
      return { ...session, status: 'VERIFIED', verifiedAt: now };
    });
  }

  complete(
    session: PickupSession,
    actorId: string,
    finalConfirmationId: string,
    items: PickupOrderRingVersion[],
    notes?: string,
  ): Promise<PickupReceipt> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, session.orderId);
      const current = await tx.handover_sessions.findFirst({
        where: { ...pickupSession, id: session.id, order_id: session.orderId },
      });
      if (!current) throw new NotFoundException('Pickup session not found');
      const existing = await tx.handover_records.findFirst({
        where: { ...pickupRecord, order_id: session.orderId },
        select: { id: true, handover_session_id: true, completed_at: true },
      });
      if (existing) {
        if (
          current.status !== 'COMPLETED' ||
          existing.handover_session_id !== current.id
        ) {
          throw new ConflictException(
            'Order already has a different pickup receipt',
          );
        }
        return { id: existing.id, completedAt: existing.completed_at };
      }
      // An open ring exception (dispatch or pickup) blocks the handover.
      await requireHandoverUnblocked(tx, session.orderId);
      await this.assertCurrentAppointment(tx, session);
      if (
        current.status !== 'VERIFIED' ||
        current.verified_via !== 'QR' ||
        !current.verified_at ||
        !current.verified_by_user_id ||
        current.verified_at.getTime() + PICKUP_VERIFICATION_MS <= Date.now() ||
        current.token_hash !== session.tokenHash
      ) {
        throw new ConflictException(
          'Verify the pickup recipient before completing handover',
        );
      }
      const completedAt = new Date();
      const snapshot = {
        finalConfirmationId,
        appointmentId: session.appointmentId,
        items: items.map(({ ringItemId, ringItemVersionId }) => ({
          ringItemId,
          ringItemVersionId,
        })),
        ...(notes ? { notes } : {}),
      };
      const recordHash = createHash('sha256')
        .update(
          JSON.stringify({
            sessionId: current.id,
            orderId: current.order_id,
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
          order_id: current.order_id,
          handover_type: TYPE,
          handover_scope: 'ORDER',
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
      await tx.appointments.updateMany({
        where: {
          id: session.appointmentId,
          order_id: session.orderId,
          status: 'SCHEDULED',
        },
        data: { status: 'COMPLETED' },
      });
      const pendingMemory = items.filter(
        (item) => item.memoryEligible === true,
      );
      if (pendingMemory.length) {
        await tx.fulfillment_events.createMany({
          data: pendingMemory.map((item) => ({
            order_id: session.orderId,
            appointment_id: session.appointmentId,
            event_type: 'MEMORY_ACTIVATION_PENDING',
            dedupe_key: `memory-activation:${record.id}:${item.ringItemId}`,
            payload_json: {
              handoverId: record.id,
              ringItemId: item.ringItemId,
            },
            due_at: completedAt,
          })),
          skipDuplicates: true,
        });
      }
      return { id: record.id, completedAt: record.completed_at };
    });
  }

  private async assertCurrentAppointment(
    tx: Prisma.TransactionClient,
    session: PickupSession,
  ) {
    if (
      !session.appointmentId ||
      !(await tx.appointments.findFirst({
        where: {
          id: session.appointmentId,
          order_id: session.orderId,
          mode: 'PICKUP',
          status: 'SCHEDULED',
        },
        select: { id: true },
      }))
    )
      throw new ConflictException('Pickup appointment has changed');
    if (
      await tx.fulfillment_events.findFirst({
        where: {
          order_id: session.orderId,
          event_type: 'ORDER_CANCELLATION_STARTED',
        },
        select: { id: true },
      })
    )
      throw new ConflictException('Order cancellation is being processed');
  }

  private async lockOrder(
    tx: Prisma.TransactionClient,
    orderId: string,
  ): Promise<void> {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
  }

  private findActive(
    tx: Prisma.TransactionClient | LegacyPrismaService,
    orderId: string,
  ) {
    return tx.handover_sessions.findFirst({
      where: {
        ...pickupSession,
        order_id: orderId,
        status: { in: ['VERIFIED', 'CREATED'] },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
  }

  private toSession(row: handover_sessions): PickupSession {
    return {
      id: row.id,
      orderId: row.order_id,
      appointmentId: row.appointment_id ?? undefined,
      status:
        (row.status === 'CREATED' && row.expires_at <= new Date()) ||
        (row.status === 'VERIFIED' &&
          row.verified_at &&
          row.verified_at.getTime() + PICKUP_VERIFICATION_MS <= Date.now())
          ? 'EXPIRED'
          : row.status,
      expiresAt: row.expires_at,
      nonce: row.qr_nonce,
      tokenHash: row.token_hash,
      verifiedAt: row.verified_at ?? undefined,
    };
  }
}

import { ConflictException, Injectable } from '@nestjs/common';
import type {
  CancellationProductionSnapshot,
  StopOrderForCancellationRequest,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { stopOrderPersonalizationForCancellation } from '../../../personalization/source-retention/infrastructure/prisma-order-personalization-stop';
import type { PickupCancellationControl } from '../application/stop-order-for-cancellation.use-case';

/** C2: stage reported for an order cancelled before its Production Lock. */
const BEFORE_PRODUCTION_LOCK = 'BEFORE_PRODUCTION_LOCK';

function preLockSnapshot(): CancellationProductionSnapshot {
  return {
    lockId: '',
    finalConfirmationId: '',
    stage: BEFORE_PRODUCTION_LOCK,
    workOrders: [],
    preLock: true,
  };
}

@Injectable()
export class PrismaPickupCancellationRepository implements PickupCancellationControl {
  constructor(private readonly prisma: LegacyPrismaService) {}

  snapshot(orderId: string, allowPreLock: boolean) {
    return this.prisma.$transaction((tx) =>
      this.readSnapshot(tx, orderId, allowPreLock),
    );
  }

  stop({
    orderId,
    requestId,
    finalConfirmationId,
    preLock,
  }: StopOrderForCancellationRequest) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('pickup:' || ${orderId}::uuid::text, 0))`;
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('production-lock:' || ${orderId}::uuid::text, 0))`;
      const dedupeKey = 'order:cancellation:' + requestId;
      const [prior] = await tx.$queryRaw<
        { snapshot: CancellationProductionSnapshot }[]
      >`
        SELECT payload_json AS snapshot FROM fulfillment.fulfillment_events
        WHERE dedupe_key = ${dedupeKey} AND order_id = ${orderId}::uuid AND event_type = 'ORDER_CANCELLATION_STARTED'
      `;
      if (prior) {
        if (
          prior.snapshot.finalConfirmationId !== finalConfirmationId ||
          (prior.snapshot.preLock === true) !== (preLock === true)
        )
          throw new ConflictException('Cancellation proof changed');
        return prior.snapshot;
      }
      if (preLock === true) return this.stopBeforeLock(tx, orderId, requestId);
      const proof = await tx.handover_records.findFirst({
        where: { order_id: orderId, claim_id: null, handover_scope: 'ORDER' },
        select: { id: true },
      });
      if (proof)
        return {
          ...(await this.readSnapshot(tx, orderId)),
          handoverAlreadyRecorded: true,
        };
      await tx.$queryRaw`
        SELECT id FROM production.work_orders WHERE order_id = ${orderId}::uuid AND claim_id IS NULL
        ORDER BY id FOR UPDATE
      `;
      const snapshot = await this.readSnapshot(tx, orderId);
      if (snapshot.finalConfirmationId !== finalConfirmationId)
        throw new ConflictException('Production Lock changed');
      const [unsettled] = await tx.$queryRaw<{ exists: boolean }[]>`
        SELECT EXISTS(
          SELECT 1 FROM production.work_order_steps s JOIN production.work_orders w ON w.id = s.work_order_id
          WHERE w.order_id = ${orderId}::uuid AND w.claim_id IS NULL AND w.status = 'IN_PROGRESS'
            AND s.status <> 'COMPLETED' AND jsonb_typeof(s.step_data_json->'materialCompletion') = 'object'
        ) AS exists
      `;
      if (unsettled?.exists)
        throw new ConflictException(
          'Finish the pending material movement before cancellation',
        );
      const outForDelivery = await tx.deliveries.findFirst({
        where: {
          order_id: orderId,
          claim_id: null,
          status: {
            in: [
              'READY_FOR_PICKUP',
              'PICKED_UP',
              'OUT_FOR_DELIVERY',
              'RETURN_TO_STORE',
            ],
          },
        },
        select: { id: true },
      });
      if (outForDelivery)
        throw new ConflictException(
          'Return the parcel to the Store before cancelling',
        );
      await tx.deliveries.updateMany({
        where: {
          order_id: orderId,
          claim_id: null,
          status: {
            in: ['CREATED', 'ASSIGNED', 'ACCEPTED', 'READY_FOR_PICKUP'],
          },
        },
        data: { status: 'CANCELLED' },
      });
      await tx.work_orders.updateMany({
        where: {
          order_id: orderId,
          claim_id: null,
          status: { in: ['PLANNED', 'ASSIGNED', 'IN_PROGRESS'] },
        },
        data: { status: 'CANCELLED' },
      });
      await tx.production_attempts.updateMany({
        where: {
          id: { in: (snapshot.workOrders ?? []).map((work) => work.attemptId) },
          claim_id: null,
          status: { in: ['CREATED', 'IN_PROGRESS', 'AWAITING_QC'] },
        },
        data: { status: 'CANCELLED' },
      });
      await tx.appointments.updateMany({
        where: { order_id: orderId, status: 'SCHEDULED' },
        data: { status: 'CANCELLED' },
      });
      await tx.handover_sessions.updateMany({
        where: {
          order_id: orderId,
          claim_id: null,
          handover_type: { in: ['SALE_PICKUP', 'SALE_DELIVERY'] },
          status: { in: ['CREATED', 'VERIFIED'] },
        },
        data: { status: 'CANCELLED' },
      });
      await tx.fulfillment_events.create({
        data: {
          order_id: orderId,
          event_type: 'ORDER_CANCELLATION_STARTED',
          dedupe_key: dedupeKey,
          payload_json: {
            lockId: snapshot.lockId,
            finalConfirmationId: snapshot.finalConfirmationId,
            stage: snapshot.stage,
            workOrders: snapshot.workOrders?.map((item) => ({ ...item })),
          },
        },
      });
      return snapshot;
    });
  }

  /**
   * C2: an FP/SW order cancelled after P1 and before its Production Lock. Runs under the order's
   * production-lock advisory lock, so a lock is either already there (answered with the lock
   * snapshot and `preLock: false`, nothing changes; Commerce then refuses the cancellation) or can
   * no longer be created: the ORDER_CANCELLATION_STARTED event written here blocks it. There is no
   * work order, delivery or handover before the lock; the personalization work is stopped and the
   * source-data purge scheduled.
   */
  private async stopBeforeLock(
    tx: Prisma.TransactionClient,
    orderId: string,
    requestId: string,
  ): Promise<CancellationProductionSnapshot> {
    const lock = await tx.design_locks.findFirst({
      where: { order_id: orderId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (lock)
      return { ...(await this.readSnapshot(tx, orderId)), preLock: false };
    await stopOrderPersonalizationForCancellation(tx, {
      orderId,
      cancellationRequestId: requestId,
      now: new Date(),
    });
    const snapshot = preLockSnapshot();
    await tx.fulfillment_events.create({
      data: {
        order_id: orderId,
        event_type: 'ORDER_CANCELLATION_STARTED',
        dedupe_key: 'order:cancellation:' + requestId,
        payload_json: {
          lockId: snapshot.lockId,
          finalConfirmationId: snapshot.finalConfirmationId,
          stage: snapshot.stage,
          workOrders: [],
          preLock: true,
        },
      },
    });
    return snapshot;
  }

  private async readSnapshot(
    tx: Prisma.TransactionClient,
    orderId: string,
    allowPreLock = false,
  ): Promise<CancellationProductionSnapshot> {
    const lock = await tx.design_locks.findFirst({
      where: { order_id: orderId, status: 'ACTIVE' },
      select: { id: true, final_confirmation_id: true },
    });
    if (!lock && allowPreLock) return preLockSnapshot();
    if (!lock)
      throw new ConflictException('Active Production Lock is required');
    const rows = await tx.work_orders.findMany({
      where: {
        order_id: orderId,
        claim_id: null,
        production_packages: { is: { design_lock_id: lock.id } },
      },
      select: {
        id: true,
        status: true,
        started_at: true,
        production_attempt_id: true,
        work_order_steps: {
          where: { status: { not: 'COMPLETED' } },
          orderBy: { sequence_no: 'asc' },
          take: 1,
          select: { step_code: true },
        },
      },
      orderBy: [
        { started_at: { sort: 'desc', nulls: 'last' } },
        { created_at: 'desc' },
      ],
    });
    return {
      lockId: lock.id,
      finalConfirmationId: lock.final_confirmation_id,
      stage:
        rows[0]?.work_order_steps[0]?.step_code ??
        rows[0]?.status ??
        'PRODUCTION_AUTHORIZED',
      workOrders: rows.map((row) => ({
        id: row.id,
        status: row.status,
        attemptId: row.production_attempt_id,
        started: Boolean(
          row.started_at || ['IN_PROGRESS', 'COMPLETED'].includes(row.status),
        ),
        stage: row.work_order_steps[0]?.step_code,
      })),
    };
  }
}

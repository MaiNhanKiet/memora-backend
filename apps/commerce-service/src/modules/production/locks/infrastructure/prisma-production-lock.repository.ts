import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type {
  CreateProductionLockRequest,
  GetWorkOrderStartProofRequest,
  ProductionLockDetail,
  WorkOrderStartProof,
} from '@app/contracts';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { ProductionLockRepository } from '../application/production-lock.repository';

@Injectable()
export class PrismaProductionLockRepository implements ProductionLockRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  create({
    orderId,
    finalConfirmationId,
    items,
    digest,
    invalidatedConfirmationIds,
  }: CreateProductionLockRequest) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('production-lock:' || ${orderId}::uuid::text, 0))`;
      const active = await tx.design_locks.findFirst({
        where: { order_id: orderId, status: 'ACTIVE' },
        include: { design_lock_items: true },
      });
      if (active?.final_confirmation_id === finalConfirmationId) {
        const versions = new Map(
          active.design_lock_items.map((item) => [
            item.ring_item_id,
            item.ring_item_version_id,
          ]),
        );
        if (
          active.lock_hash !== digest ||
          versions.size !== items.length ||
          items.some(
            (item) => versions.get(item.ringItemId) !== item.ringItemVersionId,
          )
        ) {
          throw new ConflictException(
            'Production Lock conflicts with the confirmation',
          );
        }
        return {
          lockId: active.id,
          orderId,
          finalConfirmationId,
          digest,
          items,
        };
      }
      // C2: the cancellation stop (before or after a lock) runs under the same advisory lock and
      // records this event; no new lock may follow it.
      const cancelling = await tx.fulfillment_events.findFirst({
        where: { order_id: orderId, event_type: 'ORDER_CANCELLATION_STARTED' },
        select: { id: true },
      });
      if (cancelling)
        throw new ConflictException(
          'ORDER_CANCELLATION_STARTED: the order is being cancelled',
        );
      if (active) {
        const used = await tx.production_packages.findFirst({
          where: { design_lock_id: active.id },
          select: { id: true },
        });
        if (
          used ||
          !invalidatedConfirmationIds?.includes(active.final_confirmation_id)
        ) {
          throw new ConflictException('Another Production Lock is active');
        }
        await tx.design_locks.update({
          where: { id: active.id },
          data: { status: 'VOID' },
        });
      }
      const { _max } = await tx.design_locks.aggregate({
        where: { order_id: orderId },
        _max: { lock_version: true },
      });
      const row = await tx.design_locks.create({
        data: {
          order_id: orderId,
          final_confirmation_id: finalConfirmationId,
          lock_version: (_max.lock_version ?? 0) + 1,
          lock_hash: digest,
          design_lock_items: {
            create: items.map(({ ringItemId, ringItemVersionId }) => ({
              ring_item_id: ringItemId,
              ring_item_version_id: ringItemVersionId,
              item_hash: createHash('sha256')
                .update(JSON.stringify([digest, ringItemId, ringItemVersionId]))
                .digest('hex'),
            })),
          },
        },
      });
      return { lockId: row.id, orderId, finalConfirmationId, digest, items };
    });
  }

  async readActive(
    orderId: string,
  ): Promise<Omit<ProductionLockDetail, 'quoteId'>> {
    const lock = await this.prisma.design_locks.findFirst({
      where: { order_id: orderId, status: 'ACTIVE' },
      include: { design_lock_items: { orderBy: { ring_item_id: 'asc' } } },
    });
    if (!lock) throw new NotFoundException('Production Lock not found');
    return {
      orderId: lock.order_id,
      lockId: lock.id,
      lockVersion: lock.lock_version,
      status: lock.status,
      lockedAt: lock.locked_at.toISOString(),
      finalConfirmationId: lock.final_confirmation_id,
      items: lock.design_lock_items.map((item) => ({
        ringItemId: item.ring_item_id,
        ringItemVersionId: item.ring_item_version_id,
      })),
    };
  }

  async getWorkOrderStartProof({
    orderId,
    workOrderId,
  }: GetWorkOrderStartProofRequest): Promise<WorkOrderStartProof> {
    const [proof] = await this.prisma.$queryRaw<WorkOrderStartProof[]>`
      SELECT work.order_id AS "orderId", work.id AS "workOrderId", lock.id AS "lockId",
             lock.final_confirmation_id AS "finalConfirmationId", part.ring_item_id AS "ringItemId",
             part.ring_item_version_id AS "ringItemVersionId"
      FROM production.work_orders work
      JOIN production.production_attempts a ON a.id = work.production_attempt_id
      JOIN production.production_packages pkg ON pkg.id = work.production_package_id
      JOIN production.design_locks lock ON lock.id = pkg.design_lock_id AND lock.order_id = work.order_id
      JOIN production.design_lock_items part ON part.design_lock_id = lock.id
       AND part.ring_item_id = work.ring_item_id AND part.ring_item_id = pkg.ring_item_id
       AND part.ring_item_version_id = pkg.ring_item_version_id
      WHERE work.id = ${workOrderId}::uuid AND work.order_id = ${orderId}::uuid
        AND work.claim_id IS NULL AND a.claim_id IS NULL AND a.ring_item_id = work.ring_item_id
        AND a.attempt_type = 'ORIGINAL' AND work.started_at IS NOT NULL
        AND work.status IN ('IN_PROGRESS', 'COMPLETED') AND lock.status = 'ACTIVE' AND pkg.status = 'CURRENT'
    `;
    if (!proof)
      throw new NotFoundException('Work Order start evidence not found');
    return proof;
  }
}

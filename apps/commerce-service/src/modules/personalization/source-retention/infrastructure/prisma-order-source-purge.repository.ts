import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  DueOrderSourcePurge,
  OrderSourcePurgeRepository,
  OrderSourcePurgeResult,
} from '../application/order-source-purge.repository';
import {
  ORDER_CANCELLED_BEFORE_LOCK,
  collectPersonalizationObjectKeys,
  purgedAttemptMetadata,
  purgedSourceMetadata,
} from '../domain/order-source-retention';

/**
 * Every source of the order, whatever its status: linked by a consent, a binding (active or
 * released), the capture session that accepted it, or the soundwave upload metadata. Sources are
 * created per order and never reused by another order.
 */
export async function findOrderSourceIds(
  db: Prisma.TransactionClient,
  orderId: string,
): Promise<string[]> {
  const rows = await db.personalization_sources.findMany({
    where: {
      OR: [
        { consents: { some: { order_id: orderId } } },
        { source_bindings: { some: { order_id: orderId } } },
        { capture_sessions: { is: { order_id: orderId } } },
        { metadata_json: { path: ['orderId'], equals: orderId } },
      ],
    },
    select: { id: true },
  });
  return rows.map(({ id }) => id);
}

@Injectable()
export class PrismaOrderSourcePurgeRepository implements OrderSourcePurgeRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async findDue(now: Date, limit: number): Promise<DueOrderSourcePurge[]> {
    const rows = await this.prisma.order_source_purges.findMany({
      where: { purged_at: null, due_at: { lte: now } },
      orderBy: [{ due_at: 'asc' }, { order_id: 'asc' }],
      take: limit,
      select: { order_id: true, due_at: true },
    });
    return rows.map((row) => ({ orderId: row.order_id, dueAt: row.due_at }));
  }

  async findRecordedObjectKeys(orderId: string): Promise<string[]> {
    const sourceIds = await findOrderSourceIds(this.prisma, orderId);
    const [sources, attempts, placements] = await Promise.all([
      this.prisma.personalization_sources.findMany({
        where: { id: { in: sourceIds } },
        select: {
          raw_asset_key: true,
          processed_asset_key: true,
          vector_asset_key: true,
          metadata_json: true,
        },
      }),
      this.prisma.capture_attempts.findMany({
        where: { capture_sessions: { is: { order_id: orderId } } },
        select: { metadata_json: true },
      }),
      this.prisma.personalization_placements.findMany({
        where: { personalization_source_id: { in: sourceIds } },
        select: { vector_asset_key: true },
      }),
    ]);
    return collectPersonalizationObjectKeys([sources, attempts, placements]);
  }

  completePurge(
    orderId: string,
    now: Date,
    objectsDeleted: number,
  ): Promise<OrderSourcePurgeResult | undefined> {
    return this.prisma.$transaction(async (tx) => {
      const [purge] = await tx.$queryRaw<{ purged_at: Date | null }[]>`
        SELECT purged_at FROM personalization.order_source_purges
        WHERE order_id = ${orderId}::uuid FOR UPDATE
      `;
      if (!purge || purge.purged_at) return undefined;
      const sourceIds = await findOrderSourceIds(tx, orderId);

      const attempts = await tx.capture_attempts.findMany({
        where: { capture_sessions: { is: { order_id: orderId } } },
        select: { id: true, metadata_json: true },
      });
      let captureAttempts = 0;
      for (const attempt of attempts) {
        const metadata = purgedAttemptMetadata(attempt.metadata_json, now);
        if (metadata === undefined) continue;
        await tx.capture_attempts.update({
          where: { id: attempt.id },
          data: { metadata_json: metadata as Prisma.InputJsonObject },
        });
        captureAttempts += 1;
      }

      // Placements are derived design data whose vector_asset_key (NOT NULL) points at a purged file.
      const placements = await tx.personalization_placements.deleteMany({
        where: { personalization_source_id: { in: sourceIds } },
      });
      const bindings = await tx.source_bindings.updateMany({
        where: {
          personalization_source_id: { in: sourceIds },
          released_at: null,
        },
        data: { released_at: now },
      });
      const sources = await tx.personalization_sources.findMany({
        where: { id: { in: sourceIds } },
        select: { id: true, status: true, metadata_json: true },
      });
      for (const source of sources) {
        await tx.personalization_sources.update({
          where: { id: source.id },
          data: {
            ...(source.status !== 'DELETED' && {
              status: 'DELETED',
              deleted_at: now,
              delete_reason: ORDER_CANCELLED_BEFORE_LOCK,
            }),
            raw_asset_key: null,
            raw_checksum: null,
            processed_asset_key: null,
            vector_asset_key: null,
            vector_checksum: null,
            metadata_json: purgedSourceMetadata(
              source.metadata_json,
              now,
            ) as Prisma.InputJsonObject,
          },
        });
      }

      const result: OrderSourcePurgeResult = {
        objectsDeleted,
        sources: sources.length,
        captureAttempts,
        placements: placements.count,
        bindingsReleased: bindings.count,
      };
      await tx.order_source_purges.update({
        where: { order_id: orderId },
        data: {
          purged_at: now,
          last_attempt_at: now,
          attempt_count: { increment: 1 },
          last_error: null,
          result_json: { ...result },
        },
      });
      return result;
    });
  }

  async recordFailure(orderId: string, now: Date, message: string) {
    await this.prisma.order_source_purges.updateMany({
      where: { order_id: orderId, purged_at: null },
      data: {
        last_attempt_at: now,
        attempt_count: { increment: 1 },
        last_error: message.slice(0, 500),
      },
    });
  }
}

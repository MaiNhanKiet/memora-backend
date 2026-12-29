import { Injectable } from '@nestjs/common';
import type { MemoryStatus, RingMemoryState } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { auditEventData } from '../../../platform/audit/infrastructure/audit-event.data';
import type { RingMemoriesRepository } from '../application/ring-memories.repository';

@Injectable()
export class PrismaRingMemoriesRepository implements RingMemoriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(ringItemIds: readonly string[]): Promise<number> {
    if (ringItemIds.length === 0) return Promise.resolve(0);
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      // In one order everywhere, so that two calls wait for each other instead of locking each other out.
      const created = await tx.memories.createManyAndReturn({
        data: [...ringItemIds].sort().map((id) => ({
          ring_item_id: id,
          created_at: now,
          updated_at: now,
        })),
        select: { id: true },
        skipDuplicates: true,
      });
      return record(tx, 'MEMORY_CREATED', created, now);
    });
  }

  move(
    ringItemIds: readonly string[],
    from: readonly MemoryStatus[],
    to: 'ACTIVE' | 'DISABLED',
  ): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM memory.memories
        WHERE ring_item_id = ANY(${[...ringItemIds]}::uuid[])
          AND status = ANY(${[...from]})
        ORDER BY ring_item_id
        FOR UPDATE`;
      if (locked.length === 0) return 0;
      const now = new Date();
      await tx.memories.updateMany({
        where: { id: { in: locked.map(({ id }) => id) } },
        data: {
          status: to,
          updated_at: now,
          ...(to === 'ACTIVE' && { activated_at: now }),
        },
      });
      return record(tx, `MEMORY_${ACTIONS[to]}`, locked, now);
    });
  }

  async states(ringItemIds: readonly string[]): Promise<RingMemoryState[]> {
    const rows = await this.prisma.memories.findMany({
      where: { ring_item_id: { in: [...ringItemIds] } },
      select: { ring_item_id: true, status: true },
    });
    return rows.map(({ ring_item_id, status }) => ({
      ringItemId: ring_item_id,
      status: status as MemoryStatus,
    }));
  }
}

const ACTIONS = { ACTIVE: 'ACTIVATED', DISABLED: 'DISABLED' } as const;

/** By the system: nobody asked for it. */
async function record(
  tx: Prisma.TransactionClient,
  action: string,
  memories: readonly { readonly id: string }[],
  createdAt: Date,
): Promise<number> {
  await tx.audit_events.createMany({
    data: memories.map(({ id }) =>
      auditEventData({
        action,
        entityType: 'memories',
        entityId: id,
        createdAt,
      }),
    ),
  });
  return memories.length;
}

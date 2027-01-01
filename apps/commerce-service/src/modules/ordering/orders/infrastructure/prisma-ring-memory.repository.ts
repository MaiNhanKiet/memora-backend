import { Injectable } from '@nestjs/common';
import { ORDER_REASONS } from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { wantedMemories } from '../../../shared/experience-grpc/wanted-memories';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import type {
  RingMemoryRepository,
  RingMemoryWish,
} from '../application/ring-memory.repository';

@Injectable()
export class PrismaRingMemoryRepository implements RingMemoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  enable({
    orderId,
    ringItemId,
    actorUserId,
    now,
  }: RingMemoryWish): Promise<string | undefined> {
    return this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);
      const ring = await tx.ring_items.findFirst({
        where: { id: ringItemId, order_id: orderId },
      });
      if (!ring) return ORDER_REASONS.RING_NOT_FOUND;
      const [memory] = await wantedMemories(
        tx,
        Prisma.sql`r.id = ${ringItemId}::uuid`,
        1,
      );
      // An order that waits for its deposit has none.
      if (!memory || memory.status === 'DISABLED') {
        return ORDER_REASONS.MEMORY_NOT_OPEN;
      }
      if (!memory.canHaveMemory) return ORDER_REASONS.MEMORY_NEEDS_ENGRAVING;
      if (memory.hasMemory) return undefined;
      // Of this ring alone: the design can have been ordered more than once, and it is locked.
      await tx.ring_items.update({
        where: { id: ringItemId },
        data: {
          design_snapshot: {
            ...(ring.design_snapshot as Prisma.JsonObject),
            memory_enabled: true,
          },
          updated_at: now,
        },
      });
      await recordAudit(tx, {
        actorUserId,
        action: 'ORDER_MEMORY_ENABLED',
        entityType: 'orders',
        entityId: orderId,
        changes: {
          item_no: [ring.item_no, ring.item_no],
          memory_enabled: [false, true],
        },
      });
      return undefined;
    });
  }
}

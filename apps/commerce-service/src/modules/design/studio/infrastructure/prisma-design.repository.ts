import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { readAiVersions } from '../../shared/infrastructure/ai-versions-json';
import { toStoredConfig } from '../../../shared/ring-designs/design-config-json';
import { toRingDesign } from '../../shared/infrastructure/design-row';
import { lockDesign } from '../../../shared/ring-designs/lock-design';
import { releaseAcceptedQuote } from '../../../shared/ring-designs/quote-rows';
import type {
  DeletedDesign,
  DeleteRefusal,
  DesignPage,
  DesignRepository,
} from '../application/design.repository';
import type {
  DesignContent,
  RingDesign,
} from '../../shared/domain/ring-design';

@Injectable()
export class PrismaDesignRepository implements DesignRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    customerId: string,
    { status, designType, skip, take }: DesignPage,
  ): Promise<{ items: RingDesign[]; total: number }> {
    const where = {
      customer_id: customerId,
      status,
      design_type: designType,
    };
    const [rows, total] = await Promise.all([
      this.prisma.ring_designs.findMany({
        where,
        orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
        skip,
        take,
      }),
      this.prisma.ring_designs.count({ where }),
    ]);
    return { items: rows.map(toRingDesign), total };
  }

  async find(
    customerId: string,
    designId: string,
  ): Promise<RingDesign | undefined> {
    const row = await this.prisma.ring_designs.findFirst({
      where: { id: designId, customer_id: customerId },
    });
    return row ? toRingDesign(row) : undefined;
  }

  insert(
    customerId: string,
    design: DesignContent,
    draftLimit: number,
  ): Promise<RingDesign | undefined> {
    return this.prisma.$transaction(async (tx) => {
      // Two new designs at once must not both be the last one.
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended('design-drafts:' || ${customerId}, 0))`;
      const drafts = await tx.ring_designs.count({
        where: { customer_id: customerId, status: 'DRAFT' },
      });
      if (drafts >= draftLimit) return undefined;
      const now = new Date();
      const row = await tx.ring_designs.create({
        data: {
          ...toColumns(design),
          customer_id: customerId,
          design_config: toStoredConfig(design),
          status: 'DRAFT',
          created_at: now,
          updated_at: now,
        },
      });
      return toRingDesign(row);
    });
  }

  replace(
    customerId: string,
    design: RingDesign,
    readAt: Date,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const stored = await lockDesign(tx, customerId, design.id);
      if (stored?.updated_at.getTime() !== readAt.getTime()) return false;
      // The accepted price was for the ring as it was.
      if (stored.status === 'IN_CART' && design.status === 'DRAFT') {
        await releaseAcceptedQuote(tx, design.id, new Date());
      }
      await tx.ring_designs.update({
        where: { id: design.id },
        data: {
          ...toColumns(design),
          design_config: toStoredConfig(design, stored.design_config),
          status: design.status,
          updated_at: design.updatedAt,
        },
      });
      return true;
    });
  }

  delete(
    customerId: string,
    designId: string,
  ): Promise<DeletedDesign | DeleteRefusal> {
    return this.prisma.$transaction(async (tx) => {
      const stored = await lockDesign(tx, customerId, designId);
      if (!stored) return 'MISSING';
      if (stored.status !== 'DRAFT') {
        return stored.status as 'IN_CART' | 'ORDERED';
      }
      const request = await tx.quote_requests.findFirst({
        where: { ring_design_id: designId },
        select: { id: true },
      });
      if (request) return 'QUOTED';
      await tx.ring_designs.delete({ where: { id: designId } });
      // Quotes and ordered rings show a model only of a design with a request, which is refused above.
      return {
        modelIds: readAiVersions(stored.design_config).map(
          ({ glb_asset_id }) => glb_asset_id,
        ),
      };
    });
  }
}

function toColumns(design: DesignContent) {
  return {
    name: design.name ?? null,
    design_type: design.designType,
    ring_variant_id: design.ringVariantId ?? null,
    quantity: design.quantity,
  } satisfies Partial<Prisma.ring_designsUncheckedCreateInput>;
}

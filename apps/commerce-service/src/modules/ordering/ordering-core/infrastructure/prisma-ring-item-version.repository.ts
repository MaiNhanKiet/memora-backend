import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  CreateFromCurrentInput,
  CreateFromCurrentOutcome,
  RingItemVersionRepository,
} from '../application/ring-item-version.repository';

@Injectable()
export class PrismaRingItemVersionRepository implements RingItemVersionRepository {
  constructor(private readonly prisma: PrismaService) {}

  createFromCurrent(
    input: CreateFromCurrentInput,
  ): Promise<CreateFromCurrentOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        { current_version_id: string | null }[]
      >`
        SELECT current_version_id FROM ordering.ring_items
        WHERE id = ${input.ringItemId}::uuid FOR UPDATE`;
      if (locked.length === 0) {
        return { kind: 'NOT_FOUND' };
      }
      const currentId = locked[0].current_version_id;
      const base = await tx.ring_item_versions.findFirst({
        where: { id: input.baseVersionId, ring_item_id: input.ringItemId },
        include: { ring_item_version_gemstones: true },
      });
      if (!base) {
        return { kind: 'NOT_FOUND' };
      }

      if (currentId !== base.id) {
        // Idempotent repeat: the base was already superseded by the current version.
        const current =
          currentId === null
            ? null
            : await tx.ring_item_versions.findUnique({
                where: { id: currentId },
              });
        if (
          current !== null &&
          base.status === 'SUPERSEDED' &&
          current.parent_version_id === base.id
        ) {
          return {
            kind: 'ALREADY',
            ringItemId: input.ringItemId,
            versionId: current.id,
            versionNo: current.version_no,
            status: current.status,
            parentVersionId: base.id,
            previousStatus: base.status,
          };
        }
        return { kind: 'NOT_CURRENT' };
      }
      if (!input.isValidBase(base.status)) {
        return { kind: 'INVALID_BASE', status: base.status };
      }

      const last = await tx.ring_item_versions.aggregate({
        where: { ring_item_id: input.ringItemId },
        _max: { version_no: true },
      });
      const created = await tx.ring_item_versions.create({
        data: {
          ring_item_id: input.ringItemId,
          version_no: (last._max.version_no ?? base.version_no) + 1,
          parent_version_id: base.id,
          template_variant_id: base.template_variant_id,
          target_size: base.target_size,
          personalization_package: base.personalization_package,
          memory_enabled: base.memory_enabled,
          preview_snapshot_json: base.preview_snapshot_json ?? undefined,
          status: 'DRAFT',
          change_reason: input.changeReason,
          created_by_user_id: input.createdByUserId ?? null,
        },
      });
      if (base.ring_item_version_gemstones.length > 0) {
        await tx.ring_item_version_gemstones.createMany({
          data: base.ring_item_version_gemstones.map((g) => ({
            ring_item_version_id: created.id,
            gemstone_slot_id: g.gemstone_slot_id,
            gemstone_option_id: g.gemstone_option_id,
          })),
        });
      }
      await tx.ring_item_versions.update({
        where: { id: base.id },
        data: { status: 'SUPERSEDED' },
      });
      await tx.ring_items.update({
        where: { id: input.ringItemId },
        data: { current_version_id: created.id, updated_at: new Date() },
      });
      return {
        kind: 'CREATED',
        ringItemId: input.ringItemId,
        versionId: created.id,
        versionNo: created.version_no,
        status: created.status,
        parentVersionId: base.id,
        previousStatus: base.status,
      };
    });
  }
}

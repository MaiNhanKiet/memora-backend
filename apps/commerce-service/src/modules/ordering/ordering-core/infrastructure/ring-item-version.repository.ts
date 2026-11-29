import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';

export interface VersionWithItem {
  id: string;
  ringItemId: string;
  versionNo: number;
  status: string;
  parentVersionId: string | null;
  currentVersionId: string | null;
}

export type CreateFromCurrentOutcome =
  | {
      kind: 'CREATED' | 'ALREADY';
      ringItemId: string;
      versionId: string;
      versionNo: number;
      status: string;
      parentVersionId: string;
      previousStatus: string;
    }
  | { kind: 'NOT_FOUND' }
  | { kind: 'NOT_CURRENT' }
  | { kind: 'INVALID_BASE'; status: string };

/** Persistence of the Ring Item Version lifecycle (D-P-20). */
@Injectable()
export class RingItemVersionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findVersion(id: string): Promise<VersionWithItem | null> {
    const row = await this.prisma.ring_item_versions.findUnique({
      where: { id },
      select: {
        id: true,
        ring_item_id: true,
        version_no: true,
        status: true,
        parent_version_id: true,
        ring_items_ring_item_versions_ring_item_idToring_items: {
          select: { current_version_id: true },
        },
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      ringItemId: row.ring_item_id,
      versionNo: row.version_no,
      status: row.status,
      parentVersionId: row.parent_version_id,
      currentVersionId:
        row.ring_items_ring_item_versions_ring_item_idToring_items
          .current_version_id,
    };
  }

  /** Compare-and-set: changes the status only if it is still `from`. Returns rows changed. */
  async setStatusIf(id: string, from: string, to: string): Promise<number> {
    const result = await this.prisma.ring_item_versions.updateMany({
      where: { id, status: from },
      data: { status: to },
    });
    return result.count;
  }

  /**
   * Creates version N+1 as a DRAFT copy of the current version (fields and gemstones), marks the
   * base SUPERSEDED and makes the new one current, in one transaction with the ring item row
   * locked. A repeat after success returns the version created first (ALREADY).
   */
  createFromCurrent(input: {
    ringItemId: string;
    baseVersionId: string;
    changeReason: string;
    createdByUserId?: string;
    isValidBase: (status: string) => boolean;
  }): Promise<CreateFromCurrentOutcome> {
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

import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  OrderingRingItemDetailRecord,
  OrderingRingItemVersionRecord,
  RingItemReviewTransitionInput,
} from '../application/ordering.repository';
import {
  computeRingItemVersionRevision,
  type RingItemVersionContent,
} from '../application/ring-item-version-revision';
import { toGemstoneDetailRecords } from './prisma-ordering.mappers';

export class PrismaOrderingRingItemsDelegate {
  constructor(private readonly prisma: PrismaService) {}

  async findRingItemWithDetails(
    orderId: string,
    ringItemId: string,
    actorId: string,
    guestEmail?: string,
  ): Promise<OrderingRingItemDetailRecord | undefined> {
    const order = await this.prisma.orders.findFirst({
      where: {
        id: orderId,
        OR: [
          { owner_customer_identity_id: actorId },
          ...(guestEmail ? [{ guest_email: guestEmail }] : []),
        ],
      },
    });
    if (!order) {
      return undefined;
    }

    const item = await this.prisma.ring_items.findFirst({
      where: { id: ringItemId, order_id: orderId },
      include: {
        ring_item_versions_ring_items_current_version_idToring_item_versions: {
          include: {
            template_variants: {
              include: {
                materials: { select: { name: true } },
                ring_templates: { select: { code: true, name: true } },
              },
            },
            ring_item_version_gemstones: {
              include: {
                gemstone_slots: true,
                gemstone_options: true,
                certified_gemstone: { select: { certificate_number: true } },
              },
            },
          },
        },
      },
    });

    if (!item) {
      return undefined;
    }

    const ver =
      item.ring_item_versions_ring_items_current_version_idToring_item_versions;
    const maintenancePlan =
      typeof ver?.preview_snapshot_json === 'object' &&
      ver?.preview_snapshot_json !== null &&
      'maintenancePlan' in ver.preview_snapshot_json &&
      typeof ver.preview_snapshot_json.maintenancePlan === 'string'
        ? ver.preview_snapshot_json.maintenancePlan
        : undefined;
    let replacementProofConfirmationId: string | undefined;
    if (
      order.fulfillment_mode === 'PICKUP' &&
      order.current_quote_id &&
      ['READY_FOR_HANDOVER', 'COMPLETED'].includes(order.status)
    ) {
      const replacement = await this.prisma.inventory_movements.findFirst({
        where: {
          ring_item_id: item.id,
          movement_type: 'CONSUME',
          metadata_json: { path: ['action'], equals: 'REPLACE_EQUIVALENT' },
        },
        select: { id: true },
      });
      if (replacement) {
        const confirmation = await this.prisma.final_confirmations.findFirst({
          where: {
            order_id: order.id,
            quote_id: order.current_quote_id,
            status: 'ACTIVE',
          },
          select: { id: true },
        });
        replacementProofConfirmationId = confirmation?.id;
      }
    }

    return {
      id: item.id,
      orderId: item.order_id,
      itemNo: item.item_no,
      sourceRingDesignDraftId: item.source_ring_design_draft_id,
      currentVersionId: item.current_version_id ?? undefined,
      versionNo: ver?.version_no ?? 1,
      templateVariantId: ver?.template_variants.id ?? '',
      templateCode: ver?.template_variants.ring_templates.code ?? '',
      templateName: ver?.template_variants.ring_templates.name ?? '',
      materialName: ver?.template_variants.materials.name ?? '',
      targetSize: Number(ver?.target_size ?? 0),
      personalizationPackage: ver?.personalization_package ?? 'NONE',
      memoryEnabled: ver?.memory_enabled ?? false,
      maintenancePlan,
      replacementProofConfirmationId,
      gemstones: toGemstoneDetailRecords(
        ver?.ring_item_version_gemstones ?? [],
      ),
      createdAt: item.created_at,
    };
  }

  async listRingItemVersions(
    orderId: string,
    ringItemId: string,
    actorId: string,
    guestEmail?: string,
  ): Promise<OrderingRingItemVersionRecord[] | undefined> {
    const order = await this.prisma.orders.findFirst({
      where: {
        id: orderId,
        OR: [
          { owner_customer_identity_id: actorId },
          ...(guestEmail ? [{ guest_email: guestEmail }] : []),
        ],
      },
    });
    if (!order) {
      return undefined;
    }

    const ringItem = await this.prisma.ring_items.findFirst({
      where: { id: ringItemId, order_id: orderId },
    });
    if (!ringItem) {
      return undefined;
    }

    const versions = await this.prisma.ring_item_versions.findMany({
      where: { ring_item_id: ringItemId },
      orderBy: { version_no: 'asc' },
      include: {
        template_variants: {
          include: {
            materials: { select: { name: true } },
            ring_templates: { select: { code: true, name: true } },
          },
        },
        ring_item_version_gemstones: {
          include: {
            gemstone_slots: true,
            gemstone_options: true,
            certified_gemstone: { select: { certificate_number: true } },
          },
        },
      },
    });

    return versions.map((ver) => ({
      id: ver.id,
      versionNo: ver.version_no,
      status: ver.status,
      targetSize: Number(ver.target_size),
      personalizationPackage: ver.personalization_package,
      memoryEnabled: ver.memory_enabled,
      changeReason: ver.change_reason ?? undefined,
      templateVariantId: ver.template_variants.id,
      templateCode: ver.template_variants.ring_templates.code,
      templateName: ver.template_variants.ring_templates.name,
      materialName: ver.template_variants.materials.name,
      gemstones: toGemstoneDetailRecords(ver.ring_item_version_gemstones),
      createdAt: ver.created_at,
    }));
  }

  async findCurrentRingItemVersion(
    orderId: string,
    ringItemId: string,
    actorId: string,
    guestEmail?: string,
  ): Promise<
    | {
        id: string;
        status: string;
        targetSize: number;
        memoryEnabled: boolean;
        changeReason?: string;
      }
    | undefined
  > {
    const order = await this.prisma.orders.findFirst({
      where: {
        id: orderId,
        OR: [
          { owner_customer_identity_id: actorId },
          ...(guestEmail ? [{ guest_email: guestEmail }] : []),
        ],
      },
    });
    if (!order) {
      return undefined;
    }

    const ringItem = await this.prisma.ring_items.findFirst({
      where: { id: ringItemId, order_id: orderId },
      include: {
        ring_item_versions_ring_items_current_version_idToring_item_versions: {
          select: {
            id: true,
            status: true,
            target_size: true,
            memory_enabled: true,
            change_reason: true,
          },
        },
      },
    });

    const current =
      ringItem?.ring_item_versions_ring_items_current_version_idToring_item_versions;
    if (!ringItem || !ringItem.current_version_id || !current) {
      return undefined;
    }

    return {
      id: current.id,
      status: current.status,
      targetSize: Number(current.target_size),
      memoryEnabled: current.memory_enabled,
      changeReason: current.change_reason ?? undefined,
    };
  }

  async applyRingItemReviewTransition(input: RingItemReviewTransitionInput) {
    return this.prisma.$transaction(async (tx) => {
      const [order] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM ordering.orders
        WHERE id = ${input.orderId}::uuid FOR UPDATE
      `;
      const [item] = await tx.$queryRaw<
        { current_version_id: string | null }[]
      >`
        SELECT current_version_id FROM ordering.ring_items
        WHERE id = ${input.ringItemId}::uuid AND order_id = ${input.orderId}::uuid
        FOR NO KEY UPDATE
      `;
      if (!order || !item) {
        throw new NotFoundException('Ring item not found for this order');
      }
      if (item.current_version_id !== input.ringItemVersionId) {
        throw new ConflictException(
          'Review must target the current ring item version',
        );
      }

      const version = await tx.ring_item_versions.findFirst({
        where: {
          id: input.ringItemVersionId,
          ring_item_id: input.ringItemId,
          personalization_package: { in: ['FINGERPRINT', 'SOUNDWAVE'] },
        },
        select: { status: true },
      });
      if (!version) {
        throw new ConflictException(
          'Only FINGERPRINT and SOUNDWAVE versions require review',
        );
      }
      if (version.status === input.to) {
        return { ringItemVersionId: input.ringItemVersionId, status: input.to };
      }
      if (
        order.status !== 'DESIGN_IN_PROGRESS' ||
        !input.from.includes(version.status)
      ) {
        throw new ConflictException(
          'The order or ring version is not ready for this review transition',
        );
      }

      const updated = await tx.ring_item_versions.updateMany({
        where: {
          id: input.ringItemVersionId,
          ring_item_id: input.ringItemId,
          status: version.status,
        },
        data: { status: input.to },
      });
      if (updated.count !== 1) {
        throw new ConflictException('Ring item version changed during review');
      }
      return { ringItemVersionId: input.ringItemVersionId, status: input.to };
    });
  }

  async updateCurrentRingItemVersion(
    versionId: string,
    data: {
      targetSize?: number;
      changeReason?: string;
      memoryEnabled?: boolean;
    },
    expectedContent?: RingItemVersionContent,
  ): Promise<{
    id: string;
    versionNo: number;
    status: string;
    targetSize: number;
    memoryEnabled: boolean;
    changeReason?: string;
    createdAt: Date;
  }> {
    const updateData: Prisma.ring_item_versionsUpdateInput = {
      ...(data.targetSize !== undefined
        ? { target_size: new Prisma.Decimal(data.targetSize) }
        : {}),
      ...(data.changeReason !== undefined
        ? { change_reason: data.changeReason }
        : {}),
      ...(data.memoryEnabled !== undefined
        ? { memory_enabled: data.memoryEnabled }
        : {}),
    };

    const [updated] = await this.prisma.ring_item_versions.updateManyAndReturn({
      where: {
        id: versionId,
        status: 'DRAFT',
        ring_items_ring_items_current_version_idToring_item_versions: {
          some: {},
        },
        // Atomic content guard: the row must still hold the content the caller saw.
        ...(expectedContent
          ? {
              target_size: new Prisma.Decimal(expectedContent.targetSize),
              memory_enabled: expectedContent.memoryEnabled,
              change_reason: expectedContent.changeReason ?? null,
            }
          : {}),
      },
      data: updateData,
    });
    if (!updated) {
      if (expectedContent) {
        const row = await this.prisma.ring_item_versions.findUnique({
          where: { id: versionId },
        });
        if (row && row.status === 'DRAFT') {
          throw new ConflictException(
            `VERSION_CONTENT_CHANGED:${computeRingItemVersionRevision({
              targetSize: Number(row.target_size),
              memoryEnabled: row.memory_enabled,
              changeReason: row.change_reason,
            })}`,
          );
        }
      }
      throw new ConflictException(
        'The current ring item version is no longer editable',
      );
    }

    return {
      id: updated.id,
      versionNo: updated.version_no,
      status: updated.status,
      targetSize: Number(updated.target_size),
      memoryEnabled: updated.memory_enabled,
      changeReason: updated.change_reason ?? undefined,
      createdAt: updated.created_at,
    };
  }
}

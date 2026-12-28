import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../../../generated/legacy/client';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  OrderingRingItemDetailRecord,
  OrderingRingItemVersionRecord,
  RingItemReviewTransitionInput,
} from '../application/ordering.repository';
import { computeRingItemVersionRevision } from '../application/ring-item-version-revision';
import { planDraftGemstoneChanges } from '../application/draft-gemstone-selection';
import { designDecisionNotice } from '../application/customer-notifier.port';
import { customerNotificationOutbox } from './prisma-customer-notification-outbox';
import { toGemstoneDetailRecords } from './prisma-ordering.mappers';

export class PrismaOrderingRingItemsDelegate {
  constructor(private readonly prisma: LegacyPrismaService) {}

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
      revisionKind: ver.revision_kind,
      submittedAt: ver.submitted_at ?? undefined,
      customerConfirmedAt: ver.customer_confirmed_at ?? undefined,
      parentVersionId: ver.parent_version_id ?? undefined,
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
        gemstones: readonly {
          slotNumber: number;
          gemstoneOptionId: string;
          certifiedGemstoneId?: string | null;
        }[];
        personalizationPackage: string;
        orderStatus: string;
        customerConfirmedAt?: Date;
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
            personalization_package: true,
            customer_confirmed_at: true,
            ring_item_version_gemstones: {
              select: {
                gemstone_option_id: true,
                certified_gemstone_id: true,
                gemstone_slots: { select: { slot_index: true } },
              },
            },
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
      gemstones: current.ring_item_version_gemstones.map((gem) => ({
        slotNumber: gem.gemstone_slots.slot_index,
        gemstoneOptionId: gem.gemstone_option_id,
        certifiedGemstoneId: gem.certified_gemstone_id,
      })),
      personalizationPackage: current.personalization_package,
      orderStatus: order.status,
      customerConfirmedAt: current.customer_confirmed_at ?? undefined,
    };
  }

  async applyRingItemReviewTransition(input: RingItemReviewTransitionInput) {
    return this.prisma.$transaction(async (tx) => {
      // Manager decision (approved / changes requested), also on a replay of the same decision:
      // recorded in the outbox with the transition (same event id, stored once).
      const decided = async (result: {
        ringItemVersionId: string;
        status: string;
        submittedAt?: Date;
      }) => {
        await customerNotificationOutbox(tx).notify(
          designDecisionNotice(input.orderId, result),
        );
        return result;
      };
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
        select: { status: true, parent_version_id: true, submitted_at: true },
      });
      if (!version) {
        throw new ConflictException(
          'Only FINGERPRINT and SOUNDWAVE versions require review',
        );
      }
      // The submission being reviewed: one version can be submitted again after changes.
      const submittedAt = version.submitted_at ?? undefined;
      if (version.status === input.to) {
        return decided({
          ringItemVersionId: input.ringItemVersionId,
          status: input.to,
          submittedAt,
        });
      }
      if (
        order.status !== 'DESIGN_IN_PROGRESS' ||
        !input.from.includes(version.status)
      ) {
        throw new ConflictException(
          'The order or ring version is not ready for this review transition',
        );
      }

      // Conditional on the allowed source statuses: Start Review and a customer withdraw of the
      // same version cannot both win (the order row lock serializes them, this guards the write).
      const updated = await tx.ring_item_versions.updateMany({
        where: {
          id: input.ringItemVersionId,
          ring_item_id: input.ringItemId,
          status: { in: [...input.from] },
        },
        data: {
          status: input.to,
          ...(input.to === 'SUBMITTED' ? { submitted_at: new Date() } : {}),
        },
      });
      if (updated.count !== 1) {
        throw new ConflictException('Ring item version changed during review');
      }
      if (input.to === 'SUBMITTED' && version.parent_version_id) {
        // The reviewed/withdrawn parent is replaced by this submitted revision.
        await tx.ring_item_versions.updateMany({
          where: {
            id: version.parent_version_id,
            status: {
              in: ['WITHDRAWN', 'MANAGER_APPROVED', 'CHANGES_REQUESTED'],
            },
          },
          data: { status: 'SUPERSEDED' },
        });
      }
      return decided({
        ringItemVersionId: input.ringItemVersionId,
        status: input.to,
        submittedAt,
      });
    });
  }

  async updateCurrentRingItemVersion(
    versionId: string,
    data: {
      targetSize?: number;
      changeReason?: string;
      memoryEnabled?: boolean;
      gemstoneSelections?: readonly {
        slotNumber: number;
        gemstoneOptionId: string;
      }[];
    },
    expectedRevision?: string,
  ): Promise<{
    id: string;
    versionNo: number;
    status: string;
    targetSize: number;
    memoryEnabled: boolean;
    changeReason?: string;
    createdAt: Date;
    revision: string;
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

    return this.prisma.$transaction(async (tx) => {
      // Row lock: the revision check and the writes below see one consistent state, and a
      // concurrent writer on the same version waits here, then re-reads the stones.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM ordering.ring_item_versions
        WHERE id = ${versionId}::uuid AND status = 'DRAFT'
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new ConflictException(
          'The current ring item version is no longer editable',
        );
      }
      if (expectedRevision) {
        const currentRevision = await this.readVersionRevision(tx, versionId);
        if (currentRevision !== expectedRevision.toLowerCase()) {
          throw new ConflictException(
            `VERSION_CONTENT_CHANGED:${currentRevision}`,
          );
        }
      }

      const [updated] = await tx.ring_item_versions.updateManyAndReturn({
        where: {
          id: versionId,
          status: 'DRAFT',
          ring_items_ring_items_current_version_idToring_item_versions: {
            some: {},
          },
        },
        data: updateData,
      });
      if (!updated) {
        throw new ConflictException(
          'The current ring item version is no longer editable',
        );
      }

      if (data.gemstoneSelections && data.gemstoneSelections.length > 0) {
        await this.replaceDraftGemstones(
          tx,
          updated.id,
          updated.template_variant_id,
          data.gemstoneSelections,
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
        revision: await this.readVersionRevision(tx, versionId),
      };
    });
  }

  async updateCurrentRingItemVersionMemory(input: {
    orderId: string;
    versionId: string;
    memoryEnabled: boolean;
    allowedOrderStatuses: readonly string[];
    expectedRevision?: string;
  }): Promise<{
    id: string;
    versionNo: number;
    status: string;
    targetSize: number;
    memoryEnabled: boolean;
    changeReason?: string;
    createdAt: Date;
    revision: string;
  }> {
    return this.prisma.$transaction(async (tx) => {
      // Order lock first (as Final Quote / Final Confirmation writes do), then the version row.
      const [order] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM ordering.orders WHERE id = ${input.orderId}::uuid FOR UPDATE
      `;
      const activeConfirmations = await tx.final_confirmations.count({
        where: { order_id: input.orderId, status: 'ACTIVE' },
      });
      if (
        !order ||
        !input.allowedOrderStatuses.includes(order.status) ||
        activeConfirmations > 0
      ) {
        throw new ConflictException('MEMORY_CHANGE_LOCKED');
      }
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT v.id FROM ordering.ring_item_versions v
        JOIN ordering.ring_items r ON r.current_version_id = v.id
        WHERE v.id = ${input.versionId}::uuid AND r.order_id = ${input.orderId}::uuid
        FOR UPDATE OF v
      `;
      if (locked.length === 0) {
        throw new ConflictException(
          'The ring item version is no longer the current version',
        );
      }
      if (input.expectedRevision) {
        const currentRevision = await this.readVersionRevision(
          tx,
          input.versionId,
        );
        if (currentRevision !== input.expectedRevision.toLowerCase()) {
          throw new ConflictException(
            `VERSION_CONTENT_CHANGED:${currentRevision}`,
          );
        }
      }

      const updated = await tx.ring_item_versions.update({
        where: { id: input.versionId },
        data: { memory_enabled: input.memoryEnabled },
      });
      return {
        id: updated.id,
        versionNo: updated.version_no,
        status: updated.status,
        targetSize: Number(updated.target_size),
        memoryEnabled: updated.memory_enabled,
        changeReason: updated.change_reason ?? undefined,
        createdAt: updated.created_at,
        revision: await this.readVersionRevision(tx, input.versionId),
      };
    });
  }

  /** Revision of a version computed from the rows in the caller's transaction (size, memory, reason, stones). */
  private async readVersionRevision(
    tx: Prisma.TransactionClient,
    versionId: string,
  ): Promise<string> {
    const row = await tx.ring_item_versions.findUniqueOrThrow({
      where: { id: versionId },
      select: {
        target_size: true,
        memory_enabled: true,
        change_reason: true,
        ring_item_version_gemstones: {
          select: {
            gemstone_option_id: true,
            certified_gemstone_id: true,
            gemstone_slots: { select: { slot_index: true } },
          },
        },
      },
    });
    return computeRingItemVersionRevision({
      targetSize: Number(row.target_size),
      memoryEnabled: row.memory_enabled,
      changeReason: row.change_reason,
      gemstones: row.ring_item_version_gemstones.map((gem) => ({
        slotNumber: gem.gemstone_slots.slot_index,
        gemstoneOptionId: gem.gemstone_option_id,
        certifiedGemstoneId: gem.certified_gemstone_id,
      })),
    });
  }

  /** Changes the option of existing stone rows of a DRAFT version inside the caller's transaction. */
  private async replaceDraftGemstones(
    tx: Prisma.TransactionClient,
    versionId: string,
    variantId: string,
    selections: readonly { slotNumber: number; gemstoneOptionId: string }[],
  ): Promise<void> {
    const rows = await tx.ring_item_version_gemstones.findMany({
      where: { ring_item_version_id: versionId },
      select: {
        id: true,
        gemstone_option_id: true,
        certified_gemstone_id: true,
        gemstone_slots: {
          select: { slot_index: true, gemstone_group_id: true },
        },
      },
    });
    const optionIds = selections.map(({ gemstoneOptionId }) =>
      gemstoneOptionId.toLowerCase(),
    );
    const compatibilities = await tx.template_compatibilities.findMany({
      where: {
        template_variant_id: variantId,
        gemstone_option_id: { in: optionIds },
        gemstone_options: { status: 'ACTIVE' },
      },
      select: {
        gemstone_option_id: true,
        gemstone_group_id: true,
        gemstone_options: { select: { certified_required: true } },
      },
    });
    const changes = planDraftGemstoneChanges(
      rows.map((row) => ({
        id: row.id,
        slotIndex: row.gemstone_slots.slot_index,
        groupId: row.gemstone_slots.gemstone_group_id,
        optionId: row.gemstone_option_id,
        certifiedGemstoneId: row.certified_gemstone_id,
      })),
      selections,
      compatibilities.map((option) => ({
        optionId: option.gemstone_option_id,
        groupId: option.gemstone_group_id,
        certifiedRequired: option.gemstone_options.certified_required,
      })),
    );
    for (const change of changes) {
      await tx.ring_item_version_gemstones.update({
        where: { id: change.rowId },
        data: { gemstone_option_id: change.optionId },
      });
    }
  }
}

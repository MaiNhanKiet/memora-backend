import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  CreateFromCurrentInput,
  CreateFromCurrentOutcome,
  RingItemVersionRepository,
} from '../application/ring-item-version.repository';
import { resolveFinalQuotePreparationStatus } from '../application/ordering-state';

const CHANGEABLE_ORDER_STATUSES = [
  'DESIGN_IN_PROGRESS',
  'PENDING_FINAL_QUOTE',
  'AWAITING_FINAL_CONFIRMATION',
  'AWAITING_P2',
];

@Injectable()
export class PrismaRingItemVersionRepository implements RingItemVersionRepository {
  constructor(private readonly prisma: PrismaService) {}

  createFromCurrent(
    input: CreateFromCurrentInput,
  ): Promise<CreateFromCurrentOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const [order] = await tx.$queryRaw<{ id: string; status: string }[]>`
        SELECT id, status FROM ordering.orders
        WHERE id = (SELECT order_id FROM ordering.ring_items WHERE id = ${input.ringItemId}::uuid)
        FOR UPDATE`;
      if (!order) return { kind: 'NOT_FOUND' };
      const locked = await tx.$queryRaw<
        { current_version_id: string | null }[]
      >`
        SELECT current_version_id FROM ordering.ring_items
        WHERE id = ${input.ringItemId}::uuid AND order_id = ${order.id}::uuid FOR NO KEY UPDATE`;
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
            orderId: order.id,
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
      if (
        !CHANGEABLE_ORDER_STATUSES.includes(order.status) ||
        !input.isValidBase(base.status)
      ) {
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
            certified_gemstone_id: g.certified_gemstone_id,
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
      const now = new Date();
      await tx.quotes.updateMany({
        where: {
          order_id: order.id,
          quote_type: 'FINAL',
          status: { in: ['DRAFT', 'ISSUED', 'ACCEPTED'] },
        },
        data: { status: 'SUPERSEDED' },
      });
      await tx.final_confirmations.updateMany({
        where: { order_id: order.id, status: 'ACTIVE' },
        data: {
          status: 'INVALIDATED',
          invalidated_at: now,
          invalidation_reason: 'Ring item version changed',
        },
      });
      const orderDetails = await tx.orders.findUniqueOrThrow({
        where: { id: order.id },
        select: {
          quotes_orders_current_quote_idToquotes: {
            select: { quote_type: true },
          },
          ring_items: {
            select: {
              id: true,
              ring_item_versions_ring_items_current_version_idToring_item_versions:
                {
                  select: {
                    id: true,
                    ring_item_id: true,
                    status: true,
                    personalization_package: true,
                  },
                },
            },
          },
        },
      });
      const status = resolveFinalQuotePreparationStatus(
        orderDetails.ring_items.map((item) => {
          const version =
            item.ring_item_versions_ring_items_current_version_idToring_item_versions;
          return {
            id: item.id,
            version: version && {
              id: version.id,
              ringItemId: version.ring_item_id,
              status: version.status,
              personalizationPackage: version.personalization_package,
            },
          };
        }),
      );
      await tx.orders.update({
        where: { id: order.id },
        data: {
          status,
          ...(orderDetails.quotes_orders_current_quote_idToquotes
            ?.quote_type === 'FINAL' && {
            current_quote_id: null,
          }),
          payment_action_run_at: null,
          payment_action_claim_id: null,
          payment_action_retry_count: 0,
          payment_attention_reason: null,
          updated_at: now,
        },
      });
      return {
        kind: 'CREATED',
        orderId: order.id,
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

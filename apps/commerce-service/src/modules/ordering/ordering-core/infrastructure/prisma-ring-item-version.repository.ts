import { ConflictException, Injectable } from '@nestjs/common';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { Prisma } from '../../../../../generated/legacy/client';
import type {
  ConfirmDesignOutcome,
  CreateFromCurrentInput,
  CreateFromCurrentOutcome,
  DiscardDraftOutcome,
  RingItemVersionRepository,
} from '../application/ring-item-version.repository';
import { resolveFinalQuotePreparationStatus } from '../application/ordering-state';
import {
  OPEN_DRAFT_STATUSES,
  countCustomerEditsUsed,
  decideOpenDraft,
} from '../domain/ring-item-design';

@Injectable()
export class PrismaRingItemVersionRepository implements RingItemVersionRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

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
        // Idempotent repeat: the current version already is the draft created from this base.
        const current =
          currentId === null
            ? null
            : await tx.ring_item_versions.findUnique({
                where: { id: currentId },
              });
        if (current !== null && current.parent_version_id === base.id) {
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
      const versions = await tx.ring_item_versions.findMany({
        where: { ring_item_id: input.ringItemId },
        select: { revision_kind: true, submitted_at: true },
      });
      const decision = decideOpenDraft({
        orderStatus: order.status,
        base: {
          status: base.status,
          revisionKind: base.revision_kind,
          customerConfirmedAt: base.customer_confirmed_at,
        },
        customerEditsUsed: countCustomerEditsUsed(
          versions.map((v) => ({
            id: '',
            status: '',
            revisionKind: v.revision_kind,
            submittedAt: v.submitted_at,
          })),
        ),
        requestedKind: input.revisionKind,
      });
      if (!decision.ok) {
        switch (decision.code) {
          case 'DESIGN_IN_REVIEW':
            return { kind: 'IN_REVIEW' };
          case 'DESIGN_DRAFT_OPEN':
            return { kind: 'DRAFT_OPEN' };
          case 'DESIGN_EDIT_QUOTA_USED':
            return { kind: 'QUOTA_USED' };
          default:
            return { kind: 'NOT_ALLOWED', status: base.status };
        }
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
          revision_kind: decision.kind,
          change_reason: input.changeReason,
          created_by_user_id: input.createdByUserId ?? null,
          created_by_customer_identity_id:
            input.createdByCustomerIdentityId ?? null,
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
      if (base.status === 'SUBMITTED') {
        // Conditional: Start Review (SUBMITTED -> IN_REVIEW) and withdraw are mutually exclusive.
        const withdrawn = await tx.ring_item_versions.updateMany({
          where: { id: base.id, status: 'SUBMITTED' },
          data: { status: 'WITHDRAWN' },
        });
        if (withdrawn.count !== 1) {
          throw new ConflictException('DESIGN_IN_REVIEW');
        }
      }
      await tx.ring_items.update({
        where: { id: input.ringItemId },
        data: { current_version_id: created.id, updated_at: new Date() },
      });
      await refreshOrderAfterVersionChange(tx, order.id);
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

  discardDraft(input: {
    ringItemId: string;
    draftVersionId: string;
  }): Promise<DiscardDraftOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockOrderAndRingItem(tx, input.ringItemId);
      if (!locked) return { kind: 'NOT_FOUND' };
      if (locked.currentVersionId !== input.draftVersionId) {
        return {
          kind: 'NOT_CURRENT',
          currentVersionId: locked.currentVersionId ?? '',
        };
      }
      const draft = await tx.ring_item_versions.findFirst({
        where: { id: input.draftVersionId, ring_item_id: input.ringItemId },
      });
      if (
        !draft ||
        !OPEN_DRAFT_STATUSES.includes(draft.status) ||
        !draft.parent_version_id ||
        draft.submitted_at !== null
      ) {
        return { kind: 'DRAFT_NOT_FOUND' };
      }
      const discarded = await tx.ring_item_versions.updateMany({
        where: { id: draft.id, status: { in: [...OPEN_DRAFT_STATUSES] } },
        data: { status: 'DISCARDED' },
      });
      if (discarded.count !== 1) return { kind: 'DRAFT_NOT_FOUND' };
      // A SUBMITTED version withdrawn by this draft re-enters the Manager queue.
      await tx.ring_item_versions.updateMany({
        where: { id: draft.parent_version_id, status: 'WITHDRAWN' },
        data: { status: 'SUBMITTED' },
      });
      await tx.ring_items.update({
        where: { id: input.ringItemId },
        data: {
          current_version_id: draft.parent_version_id,
          updated_at: new Date(),
        },
      });
      await refreshOrderAfterVersionChange(tx, locked.orderId);
      return {
        kind: 'DISCARDED',
        orderId: locked.orderId,
        ringItemId: input.ringItemId,
        draftVersionId: draft.id,
        draftVersionNo: draft.version_no,
        previousStatus: draft.status,
        restoredVersionId: draft.parent_version_id,
      };
    });
  }

  confirmDesign(input: {
    ringItemId: string;
    versionId: string;
  }): Promise<ConfirmDesignOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockOrderAndRingItem(tx, input.ringItemId);
      if (!locked) return { kind: 'NOT_FOUND' };
      if (locked.currentVersionId !== input.versionId) {
        return {
          kind: 'NOT_CURRENT',
          currentVersionId: locked.currentVersionId ?? '',
        };
      }
      const version = await tx.ring_item_versions.findFirst({
        where: { id: input.versionId, ring_item_id: input.ringItemId },
        select: { status: true, customer_confirmed_at: true },
      });
      if (!version || version.status !== 'MANAGER_APPROVED') {
        return { kind: 'NOT_APPROVED' };
      }
      if (version.customer_confirmed_at) {
        return {
          kind: 'ALREADY',
          ringItemId: input.ringItemId,
          versionId: input.versionId,
          confirmedAt: version.customer_confirmed_at,
        };
      }
      const confirmedAt = new Date();
      const updated = await tx.ring_item_versions.updateMany({
        where: {
          id: input.versionId,
          status: 'MANAGER_APPROVED',
          customer_confirmed_at: null,
        },
        data: { customer_confirmed_at: confirmedAt },
      });
      if (updated.count !== 1) return { kind: 'NOT_APPROVED' };
      return {
        kind: 'CONFIRMED',
        ringItemId: input.ringItemId,
        versionId: input.versionId,
        confirmedAt,
      };
    });
  }
}

/** Locks the order, then the ring item (same order as the review transition and createFromCurrent). */
async function lockOrderAndRingItem(
  tx: Prisma.TransactionClient,
  ringItemId: string,
): Promise<{ orderId: string; currentVersionId: string | null } | undefined> {
  const [order] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM ordering.orders
    WHERE id = (SELECT order_id FROM ordering.ring_items WHERE id = ${ringItemId}::uuid)
    FOR UPDATE`;
  if (!order) return undefined;
  const [item] = await tx.$queryRaw<{ current_version_id: string | null }[]>`
    SELECT current_version_id FROM ordering.ring_items
    WHERE id = ${ringItemId}::uuid AND order_id = ${order.id}::uuid FOR NO KEY UPDATE`;
  if (!item) return undefined;
  return { orderId: order.id, currentVersionId: item.current_version_id };
}

/**
 * The current version of an item changed: final quotes and confirmations built on the old one are
 * void and the order returns to the design phase. Caller holds the order row lock.
 */
async function refreshOrderAfterVersionChange(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<void> {
  const now = new Date();
  await tx.quotes.updateMany({
    where: {
      order_id: orderId,
      quote_type: 'FINAL',
      status: { in: ['DRAFT', 'ISSUED', 'ACCEPTED'] },
    },
    data: { status: 'SUPERSEDED' },
  });
  await tx.final_confirmations.updateMany({
    where: { order_id: orderId, status: 'ACTIVE' },
    data: {
      status: 'INVALIDATED',
      invalidated_at: now,
      invalidation_reason: 'Ring item version changed',
    },
  });
  const orderDetails = await tx.orders.findUniqueOrThrow({
    where: { id: orderId },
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
    where: { id: orderId },
    data: {
      status,
      ...(orderDetails.quotes_orders_current_quote_idToquotes?.quote_type ===
        'FINAL' && {
        current_quote_id: null,
      }),
      payment_action_run_at: null,
      payment_action_claim_id: null,
      payment_action_retry_count: 0,
      payment_attention_reason: null,
      updated_at: now,
    },
  });
}

import {
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_CATALOG_CDN_BASE_URL,
  resolveGlbUrl,
} from '../../../catalog/catalog-core/application/catalog.mapper';
import type { WorkOrderStartProof, ProductionOrderRing } from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  CertifiedStoneReservationRequired,
  MilestoneEligibilityChanged,
  ProductionLockNotApplicable,
  ProductionLockRetryInProgress,
  type AuthorizationCandidate,
  type LockRetryClaim,
  type LockStockShortage,
  type ProductionAuthorizationRepository,
} from '../application/production-authorization.repository';
import {
  ringShortages,
  stockQueryIds,
  type RingStockNeed,
} from '../../../shared/sellable-stock/domain/sellable-stock';
import { findSellableStock } from '../../../shared/sellable-stock/infrastructure/find-sellable-stock';
import { resolveOrderNextPayment } from '../application/ordering-state';
import { acceptFinalQuoteByPaymentInTransaction } from './prisma-ordering-quotes.delegate';
import { readP1PaymentTiming } from '../domain/p1-payment-time';
import { setCertifiedGemstoneAssignments } from '../../../inventory/inventory-core/infrastructure/prisma-certified-gemstone-allocations';

/** order-flow-gaps 1: a renewed certified stone reservation lasts as long as a new one (7 days). */
const RESERVATION_RENEWAL_MS = 7 * 24 * 60 * 60 * 1000;
import {
  ORDER_WITH_RELATIONS_INCLUDE,
  toOrderDetailRecord,
  toPaymentTransactionRecord,
} from './prisma-ordering.mappers';

const AUTHORIZED_STATUSES = [
  'PRODUCTION_AUTHORIZED',
  'IN_PRODUCTION',
  'READY_FOR_HANDOVER',
  'COMPLETED',
];
/** Orders that already hold a Production Lock and so claim stock before allocation (L1). */
const LOCKED_DEMAND_STATUSES = ['PRODUCTION_AUTHORIZED', 'IN_PRODUCTION'];
const RING_INCLUDE = {
  orderBy: { item_no: 'asc' as const },
  include: {
    ring_item_versions_ring_items_current_version_idToring_item_versions: {
      include: {
        template_variants: {
          include: {
            ring_templates: { select: { name: true, gallery_images: true } },
            materials: { select: { name: true } },
          },
        },
        ring_item_version_gemstones: { include: { gemstone_options: true } },
      },
    },
  },
};

@Injectable()
export class PrismaProductionAuthorizationRepository implements ProductionAuthorizationRepository {
  constructor(
    private readonly prisma: LegacyPrismaService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  /**
   * J-BE-03: the primary catalog image of the template (else the first by sort order), as a
   * public CDN URL. A reference picture of the template, never the customer's final design.
   */
  private templateImage(gallery: Prisma.JsonValue): {
    templateImageUrl?: string;
  } {
    const images = Array.isArray(gallery)
      ? gallery.flatMap((image) =>
          image &&
          typeof image === 'object' &&
          !Array.isArray(image) &&
          typeof image.asset_key === 'string' &&
          image.asset_key
            ? [
                {
                  key: image.asset_key,
                  primary: image.is_primary === true,
                  order:
                    typeof image.sort_order === 'number' ? image.sort_order : 0,
                },
              ]
            : [],
        )
      : [];
    const chosen =
      images.find((image) => image.primary) ??
      [...images].sort((a, b) => a.order - b.order)[0];
    if (!chosen) return {};
    const base =
      this.config?.get<string>('commerce.catalogCdnBaseUrl') ??
      DEFAULT_CATALOG_CDN_BASE_URL;
    return { templateImageUrl: resolveGlbUrl(chosen.key, base) };
  }

  getContext(orderId: string) {
    return this.prisma.$transaction((tx) => this.readContext(tx, orderId), {
      isolationLevel: 'RepeatableRead',
    });
  }

  getCandidate(orderId: string, confirmationId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const candidate = await this.readContext(tx, orderId);
      this.requireConfirmation(candidate, confirmationId);
      if (!AUTHORIZED_STATUSES.includes(candidate.status)) {
        await this.requireReservation(tx, candidate);
      }
      return candidate;
    });
  }

  getPaidMilestoneCandidate(orderId: string, claimId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      if (!(await this.isPaidMilestone(tx, orderId, claimId))) return undefined;
      // final-quote-pay-to-confirm: the paid P2 is the customer's Final Confirmation.
      await acceptFinalQuoteByPaymentInTransaction(tx, orderId);
      const candidate = await this.readContext(tx, orderId);
      await this.requireReservation(tx, candidate);
      return { ...candidate, paymentActionClaimId: claimId };
    });
  }

  async findLockStockShortages(
    orderId: string,
    candidate: AuthorizationCandidate,
  ): Promise<LockStockShortage[]> {
    if (AUTHORIZED_STATUSES.includes(candidate.status)) return [];
    const needs: RingStockNeed[] = candidate.items.map((item) => ({
      templateVariantId: item.templateVariantId,
      ordinaryGemstoneOptionIds: (item.gemstones ?? []).flatMap((gem) =>
        gem.certifiedGemstoneId ? [] : [gem.gemstoneOptionId],
      ),
    }));
    const stock = await findSellableStock(this.prisma, stockQueryIds(needs), {
      demandOrderStatuses: LOCKED_DEMAND_STATUSES,
      excludeOrderId: orderId,
    });
    return ringShortages(stock, needs).flatMap((item) => (item ? [item] : []));
  }

  claimLockRetry(orderId: string): Promise<LockRetryClaim> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const order = await tx.orders.findUnique({ where: { id: orderId } });
      if (!order) throw new NotFoundException('Order not found');
      if (AUTHORIZED_STATUSES.includes(order.status)) {
        return { kind: 'LOCKED', status: order.status };
      }
      if (order.status === 'AWAITING_FINAL_CONFIRMATION') {
        const context = await this.readContext(tx, orderId).catch(
          (error: unknown) => {
            if (error instanceof ConflictException)
              throw new ProductionLockNotApplicable();
            throw error;
          },
        );
        return {
          kind: 'CONFIRMATION',
          status: order.status,
          confirmationId: context.finalConfirmationId,
        };
      }
      if (order.status !== 'AWAITING_P1' && order.status !== 'AWAITING_P2')
        throw new ProductionLockNotApplicable();
      if (order.payment_action_claim_id)
        throw new ProductionLockRetryInProgress();
      const claimId = randomUUID();
      await tx.orders.update({
        where: { id: orderId },
        data: { payment_action_claim_id: claimId },
      });
      if (!(await this.isPaidMilestone(tx, orderId, claimId)))
        throw new ProductionLockNotApplicable();
      return { kind: 'MILESTONE', status: order.status, claimId };
    });
  }

  authorize(orderId: string, candidate: AuthorizationCandidate) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const current = await this.readContext(tx, orderId);
      this.requireConfirmation(current, candidate.finalConfirmationId);
      if (
        candidate.finalQuoteId !== current.finalQuoteId ||
        JSON.stringify(candidate.items) !== JSON.stringify(current.items)
      ) {
        throw new ConflictException(
          'The confirmed production snapshot changed',
        );
      }
      if (AUTHORIZED_STATUSES.includes(current.status)) return current.status;
      if (
        ['AWAITING_P1', 'AWAITING_P2'].includes(current.status) &&
        (!candidate.paymentActionClaimId ||
          !(await this.isPaidMilestone(
            tx,
            orderId,
            candidate.paymentActionClaimId,
          )))
      ) {
        throw new MilestoneEligibilityChanged();
      }
      const ids = await this.requireReservation(tx, current);
      await tx.allocations.updateMany({
        where: { id: { in: ids } },
        data: { expires_at: null },
      });
      await tx.orders.update({
        where: { id: orderId },
        data: {
          status: 'PRODUCTION_AUTHORIZED',
          updated_at: new Date(),
          payment_action_run_at: null,
          payment_action_claim_id: null,
          payment_action_retry_count: 0,
          payment_attention_reason: null,
        },
      });
      return 'PRODUCTION_AUTHORIZED';
    });
  }

  markStarted(proof: WorkOrderStartProof) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, proof.orderId);
      const current = await this.readContext(tx, proof.orderId);
      this.requireConfirmation(current, proof.finalConfirmationId);
      if (
        !current.items.some(
          (item) =>
            item.ringItemId === proof.ringItemId &&
            item.ringItemVersionId === proof.ringItemVersionId,
        ) ||
        !AUTHORIZED_STATUSES.includes(current.status)
      ) {
        throw new ConflictException(
          'Work Order does not match authorized production',
        );
      }
      if (current.status !== 'PRODUCTION_AUTHORIZED') return current.status;
      await tx.$executeRaw`UPDATE ordering.orders SET status = 'IN_PRODUCTION', updated_at = now() WHERE id = ${proof.orderId}::uuid`;
      return 'IN_PRODUCTION';
    });
  }

  private async lockOrder(tx: Prisma.TransactionClient, orderId: string) {
    await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM ordering.ring_items WHERE order_id = ${orderId}::uuid ORDER BY id FOR NO KEY UPDATE`;
  }

  private async isPaidMilestone(
    tx: Prisma.TransactionClient,
    orderId: string,
    claimId: string,
  ): Promise<boolean> {
    const order = await tx.orders.findFirst({
      where: {
        id: orderId,
        status: { in: ['AWAITING_P1', 'AWAITING_P2'] },
        payment_action_claim_id: claimId,
      },
      include: ORDER_WITH_RELATIONS_INCLUDE,
    });
    if (!order) return false;
    const payments = await tx.payment_transactions.findMany({
      where: { order_id: orderId },
    });
    const detail = toOrderDetailRecord(order);
    const next = resolveOrderNextPayment(
      detail,
      payments.map(toPaymentTransactionRecord),
    );
    if (order.status === 'AWAITING_P1') {
      // Only an All-NONE order (accepted Final Quote) locks after P1 alone.
      return (
        next?.stage === 'DEPOSIT_P1' &&
        next.amountDue === 0 &&
        detail.currentQuote?.quoteType === 'FINAL' &&
        payments.some(
          ({ payment_stage, transaction_type, status, metadata_json }) =>
            payment_stage === 'DEPOSIT_P1' &&
            transaction_type === 'PAYMENT' &&
            status === 'SUCCEEDED' &&
            readP1PaymentTiming(metadata_json) === 'ON_TIME',
        )
      );
    }
    return next?.stage === 'MILESTONE_P2' && next.amountDue === 0;
  }

  private async readContext(
    tx: Prisma.TransactionClient,
    orderId: string,
  ): Promise<AuthorizationCandidate> {
    const order = await tx.orders.findUnique({
      where: { id: orderId },
      include: {
        ring_items: RING_INCLUDE,
        quotes_orders_current_quote_idToquotes: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    const quote = order.quotes_orders_current_quote_idToquotes;
    const confirmations = await tx.final_confirmations.findMany({
      where: { order_id: orderId },
      include: { final_confirmation_items: true },
    });
    const active = confirmations.find(
      (row) =>
        row.status === 'ACTIVE' &&
        row.quote_id === quote?.id &&
        row.confirmed_by_customer_identity_id ===
          order.owner_customer_identity_id,
    );
    if (
      !active ||
      quote?.quote_type !== 'FINAL' ||
      quote.status !== 'ACCEPTED' ||
      !order.ring_items.length ||
      order.ring_items.length > 2 ||
      active.final_confirmation_items.length !== order.ring_items.length
    ) {
      throw new ConflictException(
        'An accepted Final Quote and matching confirmation are required',
      );
    }
    const items = order.ring_items.map((item): ProductionOrderRing => {
      const version =
        item.ring_item_versions_ring_items_current_version_idToring_item_versions;
      if (
        !version ||
        (version.personalization_package === 'NONE'
          ? version.status !== 'REVIEW_NOT_REQUIRED'
          : !['FINGERPRINT', 'SOUNDWAVE'].includes(
              version.personalization_package,
            ) || version.status !== 'MANAGER_APPROVED') ||
        !active.final_confirmation_items.some(
          (row) =>
            row.ring_item_id === item.id &&
            row.ring_item_version_id === version.id,
        ) ||
        version.ring_item_version_gemstones.some(
          (gem) =>
            gem.gemstone_options.certified_required &&
            !gem.certified_gemstone_id,
        )
      ) {
        throw new ConflictException(
          'Every ring must match its approved or review-exempt confirmed version',
        );
      }
      const { template_variants: variant } = version;
      return {
        ringItemId: item.id,
        ringItemVersionId: version.id,
        ringTemplateId: variant.ring_template_id,
        templateVariantId: variant.id,
        ...(version.personalization_package !== 'NONE' && {
          materialId: variant.material_id,
          personalizationPackage: version.personalization_package,
        }),
        templateName: variant.ring_templates.name,
        materialName: variant.materials.name,
        ...this.templateImage(variant.ring_templates.gallery_images),
        maxResizeUp: variant.max_up_delta?.toNumber(),
        maxResizeDown: variant.max_down_delta?.toNumber(),
        standardSize: Number(variant.standard_size),
        targetSize: Number(version.target_size),
        gemstones: version.ring_item_version_gemstones
          .map((gem) => ({
            gemstoneOptionId: gem.gemstone_option_id,
            certifiedGemstoneId: gem.certified_gemstone_id ?? undefined,
            quantity: 1,
          }))
          .sort((a, b) =>
            (a.gemstoneOptionId + (a.certifiedGemstoneId ?? '')).localeCompare(
              b.gemstoneOptionId + (b.certifiedGemstoneId ?? ''),
            ),
          ),
      };
    });
    return {
      status: order.status,
      finalQuoteId: quote.id,
      finalConfirmationId: active.id,
      items,
      orderNumber: order.order_no,
      invalidatedConfirmationIds: [
        'AWAITING_FINAL_CONFIRMATION',
        'AWAITING_P1',
        'AWAITING_P2',
      ].includes(order.status)
        ? confirmations
            .filter((row) => row.status === 'INVALIDATED')
            .map((row) => row.id)
        : [],
    };
  }

  private requireConfirmation(
    candidate: AuthorizationCandidate,
    confirmationId: string,
  ) {
    if (
      candidate.finalConfirmationId !== confirmationId ||
      (!['AWAITING_FINAL_CONFIRMATION', 'AWAITING_P1', 'AWAITING_P2'].includes(
        candidate.status,
      ) &&
        !AUTHORIZED_STATUSES.includes(candidate.status))
    ) {
      throw new ConflictException(
        'Production confirmation is no longer active',
      );
    }
  }

  private async requireReservation(
    tx: Prisma.TransactionClient,
    candidate: AuthorizationCandidate,
  ): Promise<string[]> {
    const gems = candidate.items.flatMap((item) =>
      (item.gemstones ?? []).flatMap((gem) =>
        gem.certifiedGemstoneId
          ? [
              {
                gemId: gem.certifiedGemstoneId,
                ringItemId: item.ringItemId,
                optionId: gem.gemstoneOptionId,
              },
            ]
          : [],
      ),
    );
    if (new Set(gems.map((gem) => gem.gemId)).size !== gems.length)
      throw new ConflictException('Certified stone assigned more than once');
    const ids: string[] = [];
    for (const gem of gems.sort((a, b) => a.gemId.localeCompare(b.gemId))) {
      const [row] = await tx.$queryRaw<{ id: string; fresh: boolean }[]>`
        SELECT a.id, (a.expires_at > clock_timestamp()) AS fresh
        FROM inventory.certified_gemstones g
        JOIN inventory.allocations a ON a.certified_gemstone_id = g.id
        WHERE g.id = ${gem.gemId}::uuid AND a.ring_item_id = ${gem.ringItemId}::uuid
          AND g.status = 'RESERVED' AND a.status = 'RESERVED'
        FOR NO KEY UPDATE OF g, a
      `;
      if (row) {
        // order-flow-gaps 1: a RESERVED stone is never released by time, so a reservation past
        // its 7 days still belongs to this ring and nobody else can hold it. Renew it instead of
        // leaving the paid order stuck.
        if (!row.fresh)
          await tx.allocations.update({
            where: { id: row.id },
            data: {
              expires_at: new Date(Date.now() + RESERVATION_RENEWAL_MS),
              updated_at: new Date(),
            },
          });
        ids.push(row.id);
        continue;
      }
      // The stone was released by staff and is free again: reserve the confirmed stone back for
      // this ring. Held or allocated elsewhere, damaged or sold: the order still needs the store.
      const reserved = await setCertifiedGemstoneAssignments(
        tx,
        [
          {
            certifiedGemstoneId: gem.gemId,
            ringItemId: gem.ringItemId,
            gemstoneOptionId: gem.optionId,
          },
        ],
        'RESERVED',
      );
      const allocation = reserved?.[0];
      if (!allocation) throw new CertifiedStoneReservationRequired();
      ids.push(allocation.id);
    }
    return ids;
  }
}

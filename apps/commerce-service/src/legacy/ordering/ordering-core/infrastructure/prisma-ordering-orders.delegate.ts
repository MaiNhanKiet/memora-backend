import { scheduleOrderPaymentAction } from '../../../shared/order-payment-scheduling/infrastructure/prisma-order-payment-schedule';
import { p1DeadlineFrom } from '../domain/p1-payment-time';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  OPEN_CANCELLATION_STATUSES,
  PAYMENT_ATTENTION_REASONS,
  PRODUCTION_ATTENTION_REASONS,
} from '../application/admin-order-work';
import {
  ADMIN_ORDER_STAGES,
  type AdminOrderEvent,
  type RingItemSummary,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/legacy/client';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  extractCertifiedPriceVersionIds,
  extractMaintenancePlan,
  parseGemstoneSelections,
} from '../../../design/cart/application/cart.mapper';
import { resolveGemstoneSelections } from '../../../shared/gemstone-configuration/infrastructure/resolve-gemstone-selections';
import {
  releaseCertifiedGemstoneAssignments,
  setCertifiedGemstoneAssignments,
} from '../../../inventory/inventory-core/infrastructure/prisma-certified-gemstone-allocations';
import { releaseOrderStockLotAllocations } from '../../../inventory/inventory-core/infrastructure/prisma-stock-lot-allocations';
import { findSellableStock } from '../../../shared/sellable-stock/infrastructure/find-sellable-stock';
import {
  outOfStockMessage,
  ringShortages,
  stockQueryIds,
} from '../../../shared/sellable-stock/domain/sellable-stock';
import { estimatePriceInTransaction } from '../../../pricing/pricing-core/infrastructure/prisma-pricing.repository';
import type {
  CreatedOrderReplayRecord,
  CreateOrderTransactionInput,
  CreateOrderTransactionResult,
  OrderingDetailRecord,
  OrderingDraftRecord,
  OrderingListItemRecord,
  OrderingPersonalizationContextRecord,
} from '../application/ordering.repository';
import { issueAllNoneFinalQuoteInTransaction } from './prisma-ordering-quotes.delegate';
import {
  assertOrderCancellable,
  resolvePaymentCredit,
} from '../application/ordering-state';
import { POLISHING_3Y_POLICY } from '../domain/final-quote-maintenance-plan';
import { orderCancelledNotice } from '../application/customer-notifier.port';
import { customerNotificationOutbox } from './prisma-customer-notification-outbox';
import {
  ORDER_WITH_RELATIONS_INCLUDE,
  LATEST_ORDER_CANCELLATION,
  toOrderDetailRecord,
  toOrderListItemRecord,
  toPaymentTransactionRecord,
} from './prisma-ordering.mappers';
import { gemstoneLineMetadata } from './quote-line-gemstones';

type ProvisionalQuoteLine = Pick<
  Prisma.quote_itemsCreateManyInput,
  | 'component_type'
  | 'description'
  | 'price_version_id'
  | 'pricing_rule_id'
  | 'metadata_json'
> & { amount: Prisma.Decimal };

async function priceDraftForCheckout(
  tx: Prisma.TransactionClient,
  draft: OrderingDraftRecord,
  at: Date,
) {
  const maintenancePlan = extractMaintenancePlan(draft.gemstoneConfigJson);
  const selections = await resolveGemstoneSelections(
    tx,
    draft.templateVariantId,
    parseGemstoneSelections(draft.gemstoneConfigJson),
    at,
  );
  const certified = selections.flatMap((selection) =>
    selection.certifiedGemstoneId ? [selection] : [],
  );
  const storedPriceIds = extractCertifiedPriceVersionIds(
    draft.gemstoneConfigJson,
  );
  if (
    storedPriceIds.join(',') !==
    certified.map(({ priceVersionId }) => priceVersionId).join(',')
  ) {
    throw new ConflictException(
      'Certified gemstone price changed. Update your cart item before placing the order',
    );
  }

  const slotRows = await tx.gemstone_slots.findMany({
    where: { id: { in: selections.map(({ slotId }) => slotId) } },
    select: { id: true, slot_index: true },
  });
  const slotOf = (slotId: string) => ({
    gemstoneSlotId: slotId,
    slotNumber: slotRows.find(({ id }) => id === slotId)?.slot_index ?? 0,
  });
  const ordinary = selections.filter(
    ({ certifiedGemstoneId }) => !certifiedGemstoneId,
  );
  const pricing = await estimatePriceInTransaction(
    tx,
    {
      templateVariantId: draft.templateVariantId,
      targetSize: draft.targetSize,
      personalizationPackage: draft.personalizationPackage,
      maintenancePlan,
      gemstoneOptionIds: selections
        .filter(({ certifiedGemstoneId }) => !certifiedGemstoneId)
        .map(({ optionId }) => optionId),
    },
    at,
  );
  const { breakdown } = pricing.estimate;
  const quoteLines: ProvisionalQuoteLine[] = [
    {
      component_type: 'RING_BLANK',
      description: `${draft.templateName} - ${draft.materialName}`,
      amount: new Prisma.Decimal(breakdown.baseBlankPrice),
      price_version_id: pricing.blankPriceVersionId,
    },
    ...pricing.gemstones.map(({ priceVersionId, price }, index) => ({
      component_type: 'GEMSTONE',
      amount: new Prisma.Decimal(price),
      price_version_id: priceVersionId,
      metadata_json: gemstoneLineMetadata({
        gemstoneOptionId: ordinary[index].optionId,
        slots: [slotOf(ordinary[index].slotId)],
      }),
    })),
    ...certified.map((gemstone) => ({
      component_type: 'GEMSTONE',
      amount: new Prisma.Decimal(gemstone.certifiedPrice),
      price_version_id: gemstone.priceVersionId,
      metadata_json: gemstoneLineMetadata({
        gemstoneOptionId: gemstone.optionId,
        certifiedGemstoneId: gemstone.certifiedGemstoneId,
        slots: [slotOf(gemstone.slotId)],
      }),
    })),
  ];
  if (pricing.resizeRuleId) {
    quoteLines.push({
      component_type: 'RESIZE',
      amount: new Prisma.Decimal(breakdown.resizeFee).toDecimalPlaces(2),
      pricing_rule_id: pricing.resizeRuleId,
    });
  }
  if (pricing.personalizationPriceVersionId) {
    quoteLines.push({
      component_type: 'PERSONALIZATION',
      amount: new Prisma.Decimal(breakdown.personalizationFee),
      price_version_id: pricing.personalizationPriceVersionId,
    });
  }
  if (pricing.maintenancePlanPriceVersionId) {
    quoteLines.push({
      component_type: 'MAINTENANCE_PLAN',
      description: maintenancePlan,
      amount: new Prisma.Decimal(breakdown.maintenancePlanFee),
      price_version_id: pricing.maintenancePlanPriceVersionId,
      metadata_json: { maintenancePlan: POLISHING_3Y_POLICY },
    });
  }
  const total = quoteLines.reduce(
    (sum, line) => sum.add(line.amount),
    new Prisma.Decimal(0),
  );
  if (!total.equals(draft.estimatedPrice)) {
    throw new ConflictException(
      `The price for draft ${draft.id} changed. Update your cart item before placing the order`,
    );
  }

  return { draft, maintenancePlan, selections, certified, quoteLines, total };
}

/**
 * confirm-refund-queue (Kiệt, 2026-12-11): an order refund (not a claim one) still PENDING whose
 * bank transfer evidence is recorded (metadata settlement.requestId) and not yet confirmed.
 * A refund without evidence is not the Manager's work yet (the Store uploads it).
 */
const REFUND_WITH_EVIDENCE: Prisma.payment_transactionsWhereInput = {
  transaction_type: 'REFUND',
  status: 'PENDING',
  claim_id: null,
  metadata_json: { path: ['settlement', 'requestId'], string_starts_with: '' },
};

/** order-list-actions (Kiệt, 2026-12-11): the Manager work queues of GET /admin/orders. */
const NEEDS_ACTION_WHERE: Record<string, Prisma.ordersWhereInput> = {
  DECIDE_CANCELLATION: {
    order_cancellation_requests: {
      some: { status: { in: [...OPEN_CANCELLATION_STATUSES] } },
    },
  },
  CONFIRM_REFUND: {
    order_cancellation_requests: { some: { status: 'REFUND_PENDING' } },
    payment_transactions: { some: REFUND_WITH_EVIDENCE },
  },
  RESOLVE_PRODUCTION: {
    payment_attention_reason: { in: [...PRODUCTION_ATTENTION_REASONS] },
  },
  RECONCILE_PAYMENT: {
    payment_attention_reason: { in: [...PAYMENT_ATTENTION_REASONS] },
  },
  CREATE_FINAL_QUOTE: { status: 'PENDING_FINAL_QUOTE' },
};

/**
 * sort=urgency: the same priority as nextAction. `outside` is the null-safe opposite of `inside`:
 * a plain NOT on payment_attention_reason IN (...) is NULL (not true) for orders without a reason,
 * which dropped them from the later buckets.
 */
const URGENCY_BUCKETS: readonly {
  inside: Prisma.ordersWhereInput;
  outside: Prisma.ordersWhereInput;
}[] = [
  {
    inside: NEEDS_ACTION_WHERE.DECIDE_CANCELLATION,
    outside: {
      order_cancellation_requests: {
        none: { status: { in: [...OPEN_CANCELLATION_STATUSES] } },
      },
    },
  },
  {
    inside: NEEDS_ACTION_WHERE.CONFIRM_REFUND,
    outside: {
      OR: [
        { order_cancellation_requests: { none: { status: 'REFUND_PENDING' } } },
        { payment_transactions: { none: REFUND_WITH_EVIDENCE } },
      ],
    },
  },
  {
    inside: NEEDS_ACTION_WHERE.RESOLVE_PRODUCTION,
    outside: {
      OR: [
        { payment_attention_reason: null },
        {
          payment_attention_reason: {
            notIn: [...PRODUCTION_ATTENTION_REASONS],
          },
        },
      ],
    },
  },
  {
    inside: NEEDS_ACTION_WHERE.RECONCILE_PAYMENT,
    outside: {
      OR: [
        { payment_attention_reason: null },
        {
          payment_attention_reason: { notIn: [...PAYMENT_ATTENTION_REASONS] },
        },
      ],
    },
  },
  {
    inside: NEEDS_ACTION_WHERE.CREATE_FINAL_QUOTE,
    outside: { status: { not: 'PENDING_FINAL_QUOTE' } },
  },
];

export class PrismaOrderingOrdersDelegate {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async findDraftsByIds(
    draftIds: readonly string[],
  ): Promise<OrderingDraftRecord[]> {
    const rows = await this.prisma.ring_design_drafts.findMany({
      where: {
        id: { in: [...draftIds] },
        status: 'IN_CART',
        carts: {
          status: 'ACTIVE',
          OR: [{ expires_at: null }, { expires_at: { gt: new Date() } }],
        },
      },
      include: {
        carts: {
          select: {
            user_id: true,
            guest_session_id: true,
          },
        },
        template_variants: {
          include: {
            materials: { select: { name: true } },
            ring_templates: { select: { code: true, name: true } },
          },
        },
      },
    });

    return rows.map((d) => ({
      id: d.id,
      cartId: d.cart_id ?? undefined,
      ownerUserId: d.owner_user_id ?? undefined,
      guestSessionId: d.guest_session_id ?? undefined,
      cartOwnerUserId: d.carts?.user_id ?? undefined,
      cartGuestSessionId: d.carts?.guest_session_id ?? undefined,
      templateVariantId: d.template_variant_id,
      templateCode: d.template_variants.ring_templates.code,
      templateName: d.template_variants.ring_templates.name,
      materialName: d.template_variants.materials.name,
      targetSize: Number(d.target_size),
      personalizationPackage: d.personalization_package,
      memoryEnabled: d.memory_enabled,
      gemstoneConfigJson: d.gemstone_config_json,
      updatedAt: d.updated_at,
      estimatedPrice: d.estimated_price ? Number(d.estimated_price) : 0,
    }));
  }

  async findCreatedOrderByRequestId(
    requestId: string,
  ): Promise<CreatedOrderReplayRecord | undefined> {
    const order = await this.prisma.orders.findUnique({
      where: { id: requestId },
      include: {
        ring_items: {
          orderBy: { item_no: 'asc' },
          include: {
            ring_item_versions_ring_item_versions_ring_item_idToring_items: {
              where: { version_no: 1 },
              include: {
                template_variants: {
                  include: {
                    materials: { select: { name: true } },
                    ring_templates: { select: { code: true, name: true } },
                  },
                },
              },
            },
          },
        },
        quotes_quotes_order_idToorders: {
          where: { quote_type: 'PROVISIONAL', version_no: 1 },
          select: { total_amount: true },
        },
      },
    });
    if (!order) return undefined;
    const confirmation = await this.prisma.final_confirmations.findFirst({
      where: {
        order_id: order.id,
        status: 'ACTIVE',
        quotes: { quote_type: 'FINAL', status: 'ACCEPTED' },
      },
      orderBy: { confirmed_at: 'desc' },
      select: { id: true, quote_id: true },
    });
    const items: RingItemSummary[] = [];
    for (const ringItem of order.ring_items) {
      const version =
        ringItem
          .ring_item_versions_ring_item_versions_ring_item_idToring_items[0];
      if (!version) continue;
      items.push({
        id: ringItem.id,
        itemNo: ringItem.item_no,
        sourceRingDesignDraftId: ringItem.source_ring_design_draft_id ?? '',
        currentVersionId: version.id,
        versionNo: 1,
        templateVariantId: version.template_variant_id,
        templateCode: version.template_variants.ring_templates.code,
        templateName: version.template_variants.ring_templates.name,
        materialName: version.template_variants.materials.name,
        targetSize: Number(version.target_size),
        personalizationPackage: version.personalization_package,
        memoryEnabled: version.memory_enabled,
      });
    }
    return {
      ownerCustomerIdentityId: order.owner_customer_identity_id,
      fulfillmentMode: order.fulfillment_mode ?? undefined,
      recipientName: order.recipient_name ?? undefined,
      recipientPhone: order.recipient_phone ?? undefined,
      recipientEmail: order.recipient_email ?? undefined,
      deliveryAddressJson: order.delivery_address_json,
      sourcePlanMode: order.source_plan_mode,
      sourceDraftIds: items.map((item) => item.sourceRingDesignDraftId),
      result: {
        orderId: order.id,
        orderNo: order.order_no,
        status: order.status,
        sourcePlanMode: order.source_plan_mode,
        createdAt: order.created_at,
        itemsCount: items.length,
        totalAmount: Number(
          order.quotes_quotes_order_idToorders[0]?.total_amount ?? 0,
        ),
        items,
        ...(confirmation
          ? {
              finalQuote: {
                status: 'CONFIRMED' as const,
                quoteId: confirmation.quote_id,
                confirmationId: confirmation.id,
                nextOrderStatus: order.status,
                totalAmount: Number(
                  order.quotes_quotes_order_idToorders[0]?.total_amount ?? 0,
                ),
              },
            }
          : {}),
      },
    };
  }

  async createOrderTransaction(
    params: CreateOrderTransactionInput,
  ): Promise<CreateOrderTransactionResult> {
    const timestamp = Date.now();
    const randomSuffix = Math.random()
      .toString(36)
      .substring(2, 6)
      .toUpperCase();
    const orderNo = `ORD-${timestamp}-${randomSuffix}`;
    const quoteNo = `QUO-${timestamp}-${randomSuffix}`;

    const createOrder = async (tx: Prisma.TransactionClient) => {
      const cartId = params.createdFromCartId;
      if (
        !cartId ||
        params.selectedDrafts.some((draft) => draft.cartId !== cartId)
      ) {
        throw new ConflictException(
          'The selected drafts no longer belong to one cart',
        );
      }
      await tx.$queryRaw`SELECT id FROM design.carts WHERE id = ${cartId}::uuid FOR NO KEY UPDATE`;
      const pricedAt = new Date();
      const cart = await tx.carts.findFirst({
        where: {
          id: cartId,
          status: 'ACTIVE',
          OR: [{ expires_at: null }, { expires_at: { gt: pricedAt } }],
        },
        select: { id: true },
      });
      if (!cart)
        throw new ConflictException(
          'The cart has expired or is no longer active',
        );
      const pricedDrafts = await Promise.all(
        params.selectedDrafts.map((draft) =>
          priceDraftForCheckout(tx, draft, pricedAt),
        ),
      );
      const totalAmount = pricedDrafts.reduce(
        (sum, pricedDraft) => sum.add(pricedDraft.total),
        new Prisma.Decimal(0),
      );
      // The customer confirmed validate-checkout finalTotal (delivery is 0); nothing is written
      // when the re-priced total differs.
      if (!totalAmount.equals(params.expectedTotal)) {
        throw new ConflictException(`PRICE_CHANGED:${totalAmount.toFixed()}`);
      }
      // Customer stock check (cart-stock-check S2a): no reservation, re-read in this transaction.
      const stockNeeds = pricedDrafts.map(({ draft, selections }) => ({
        templateVariantId: draft.templateVariantId,
        ordinaryGemstoneOptionIds: selections.flatMap((selection) =>
          selection.certifiedGemstoneId ? [] : [selection.optionId],
        ),
      }));
      const shortage = ringShortages(
        await findSellableStock(tx, stockQueryIds(stockNeeds)),
        stockNeeds,
      ).find((item) => item !== undefined);
      if (shortage) throw new ConflictException(outOfStockMessage(shortage));
      const converted = await tx.ring_design_drafts.updateMany({
        where: {
          status: 'IN_CART',
          cart_id: cartId,
          OR: params.selectedDrafts.map((draft) => ({
            id: draft.id,
            updated_at: draft.updatedAt,
          })),
        },
        data: { status: 'CONVERTED', cart_id: null, updated_at: new Date() },
      });
      if (converted.count !== params.selectedDrafts.length) {
        throw new ConflictException(
          'A selected draft has changed or is no longer in the cart',
        );
      }

      const order = await tx.orders.create({
        data: {
          ...(params.requestId ? { id: params.requestId } : {}),
          order_no: orderNo,
          owner_customer_identity_id: params.ownerCustomerIdentityId,
          guest_email: params.guestEmail,
          guest_phone: params.guestPhone,
          created_from_cart_id: params.createdFromCartId,
          status: params.status,
          source_plan_mode: params.sourcePlanMode,
          pre_p1_notice_version: params.preP1NoticeVersion,
          privacy_notice_acknowledged_at: params.privacyNoticeAcknowledgedAt,
          p1_nonrefund_acknowledged_at: params.p1NonrefundAcknowledgedAt,
          pre_p1_evidence_json:
            (params.preP1EvidenceJson as Prisma.InputJsonValue | undefined) ??
            Prisma.JsonNull,
          fulfillment_mode: params.fulfillmentMode,
          recipient_name: params.recipientName,
          recipient_phone: params.recipientPhone,
          recipient_email: params.recipientEmail,
          delivery_address_json:
            params.deliveryAddressJson as Prisma.InputJsonValue,
        },
      });

      const quote = await tx.quotes.create({
        data: {
          quote_no: quoteNo,
          order_id: order.id,
          quote_type: 'PROVISIONAL',
          version_no: 1,
          status: 'ISSUED',
          subtotal_amount: totalAmount,
          delivery_amount: new Prisma.Decimal(0),
          adjustment_amount: new Prisma.Decimal(0),
          total_amount: totalAmount,
          currency: 'VND',
          issued_at: new Date(),
        },
      });

      let itemNumber = 1;
      const createdItems: RingItemSummary[] = [];
      const certifiedAssignments: {
        ringItemId: string;
        certifiedGemstoneId: string;
        gemstoneOptionId: string;
      }[] = [];
      for (const {
        draft,
        maintenancePlan,
        selections,
        certified,
        quoteLines,
      } of pricedDrafts) {
        const ringItem = await tx.ring_items.create({
          data: {
            order_id: order.id,
            item_no: itemNumber,
            source_ring_design_draft_id: draft.id,
          },
        });

        const ringItemVersion = await tx.ring_item_versions.create({
          data: {
            ring_item_id: ringItem.id,
            version_no: 1,
            template_variant_id: draft.templateVariantId,
            target_size: new Prisma.Decimal(draft.targetSize),
            personalization_package: draft.personalizationPackage,
            memory_enabled: draft.memoryEnabled,
            preview_snapshot_json: maintenancePlan
              ? { maintenancePlan }
              : Prisma.JsonNull,
            status:
              draft.personalizationPackage === 'NONE'
                ? 'REVIEW_NOT_REQUIRED'
                : 'DRAFT',
            change_reason: 'INITIAL_SNAPSHOT',
            created_by_customer_identity_id: params.ownerCustomerIdentityId,
          },
        });

        await tx.ring_items.update({
          where: { id: ringItem.id },
          data: { current_version_id: ringItemVersion.id },
        });

        for (const selection of selections) {
          await tx.ring_item_version_gemstones.create({
            data: {
              ring_item_version_id: ringItemVersion.id,
              gemstone_slot_id: selection.slotId,
              gemstone_option_id: selection.optionId,
              certified_gemstone_id: selection.certifiedGemstoneId,
            },
          });
        }
        for (const gemstone of certified) {
          certifiedAssignments.push({
            ringItemId: ringItem.id,
            certifiedGemstoneId: gemstone.certifiedGemstoneId,
            gemstoneOptionId: gemstone.optionId,
          });
        }
        await tx.quote_items.createMany({
          data: quoteLines.map(({ amount, ...line }) => ({
            ...line,
            quote_id: quote.id,
            ring_item_id: ringItem.id,
            quantity: 1,
            unit_amount: amount,
            line_amount: amount,
            price_source_type: line.pricing_rule_id
              ? 'PRICING_RULE'
              : 'PRICE_VERSION',
          })),
        });

        createdItems.push({
          id: ringItem.id,
          itemNo: itemNumber,
          sourceRingDesignDraftId: draft.id,
          currentVersionId: ringItemVersion.id,
          versionNo: 1,
          templateVariantId: draft.templateVariantId,
          templateCode: draft.templateCode,
          templateName: draft.templateName,
          materialName: draft.materialName,
          targetSize: draft.targetSize,
          personalizationPackage: draft.personalizationPackage,
          memoryEnabled: draft.memoryEnabled,
        });

        itemNumber++;
      }

      const updatedOrder = await tx.orders.update({
        where: { id: order.id },
        data: { current_quote_id: quote.id },
      });
      if (updatedOrder.status === 'AWAITING_P1') {
        await scheduleOrderPaymentAction(
          tx,
          order.id,
          'AWAITING_P1',
          p1DeadlineFrom(order.created_at),
        );
      }

      if (
        !(await setCertifiedGemstoneAssignments(
          tx,
          certifiedAssignments,
          'HOLD',
        ))
      ) {
        throw new ConflictException(
          'One or more certified gemstones are no longer available',
        );
      }

      const finalQuote = params.autoFinalQuote
        ? await issueAllNoneFinalQuoteInTransaction(tx, {
            orderId: order.id,
            customerIdentityId: params.ownerCustomerIdentityId,
            expectedTotal: params.autoFinalQuote.expectedTotal,
          })
        : undefined;

      return {
        orderId: updatedOrder.id,
        orderNo: updatedOrder.order_no,
        status:
          finalQuote?.status === 'CONFIRMED'
            ? finalQuote.nextOrderStatus
            : updatedOrder.status,
        sourcePlanMode: updatedOrder.source_plan_mode,
        createdAt: updatedOrder.created_at,
        itemsCount: params.selectedDrafts.length,
        totalAmount: Number(totalAmount),
        items: createdItems,
        ...(finalQuote ? { finalQuote } : {}),
      };
    };

    try {
      return await this.prisma.$transaction(createOrder, {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      });
    } catch (error) {
      if (params.requestId) {
        // A concurrent request with the same id may have won the cart lock and committed.
        const replay = await this.findCreatedOrderByRequestId(params.requestId);
        if (replay) {
          if (replay.ownerCustomerIdentityId !== params.ownerCustomerIdentityId)
            throw new ConflictException('REQUEST_ID_IN_USE');
          return replay.result;
        }
      }
      if (error instanceof NotFoundException) {
        throw new ConflictException(
          'A selected draft no longer has valid pricing. Review your cart before placing the order',
        );
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'A selected draft or its inventory changed. Refresh your cart before placing the order',
        );
      }
      throw error;
    }
  }

  async listOrders(
    actorId: string,
    guestEmail?: string,
    status?: string,
    skip = 0,
    take = 20,
  ): Promise<{ items: OrderingListItemRecord[]; total: number }> {
    const where: Prisma.ordersWhereInput = {
      OR: [
        { owner_customer_identity_id: actorId },
        ...(guestEmail ? [{ guest_email: guestEmail }] : []),
      ],
      ...(status ? { status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.orders.findMany({
        where,
        skip,
        take,
        orderBy: { created_at: 'desc' },
        include: {
          order_cancellation_requests: LATEST_ORDER_CANCELLATION,
          quotes_orders_current_quote_idToquotes: true,
          _count: { select: { ring_items: true } },
        },
      }),
      this.prisma.orders.count({ where }),
    ]);

    return { items: items.map((o) => toOrderListItemRecord(o)), total };
  }

  async findOrderById(
    orderId: string,
    actorId: string,
    guestEmail?: string,
  ): Promise<OrderingDetailRecord | undefined> {
    const row = await this.prisma.orders.findFirst({
      where: {
        id: orderId,
        OR: [
          { owner_customer_identity_id: actorId },
          ...(guestEmail ? [{ guest_email: guestEmail }] : []),
        ],
      },
      include: ORDER_WITH_RELATIONS_INCLUDE,
    });

    return row ? toOrderDetailRecord(row) : undefined;
  }

  async listAdminOrders(params: {
    orderIds?: string[];
    page?: number;
    limit?: number;
    status?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    needsAction?: string;
    attention?: string;
    cancellationRequested?: boolean;
    sort?: string;
    stage?: string;
  }): Promise<{
    items: OrderingListItemRecord[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = params.page && params.page > 0 ? params.page : 1;
    const limit = params.limit && params.limit > 0 ? params.limit : 20;
    const skip = (page - 1) * limit;

    const and: Prisma.ordersWhereInput[] = [];
    if (params.orderIds?.length) {
      and.push({
        id: { in: params.orderIds },
        fulfillment_mode: 'DELIVERY',
        status: 'READY_FOR_HANDOVER',
      });
    }
    if (params.status) and.push({ status: params.status });
    if (params.search) {
      const search = params.search.trim();
      and.push({
        OR: [
          { order_no: { contains: search, mode: 'insensitive' } },
          { recipient_name: { contains: search, mode: 'insensitive' } },
          { recipient_phone: { contains: search } },
        ],
      });
    }
    if (params.dateFrom || params.dateTo) {
      and.push({
        created_at: {
          ...(params.dateFrom ? { gte: new Date(params.dateFrom) } : {}),
          ...(params.dateTo ? { lte: new Date(params.dateTo) } : {}),
        },
      });
    }
    // order-list-actions (Kiệt, 2026-12-11): the Manager work queues.
    if (params.needsAction) {
      const queue = NEEDS_ACTION_WHERE[params.needsAction];
      if (!queue) throw new BadRequestException('Invalid needsAction');
      and.push(queue);
    }
    if (params.attention)
      and.push({ payment_attention_reason: params.attention });
    // order-stage-filter: a stage is a set of statuses (ANDed with status: empty when outside).
    if (params.stage) {
      const statuses = (
        ADMIN_ORDER_STAGES as Record<string, readonly string[]>
      )[params.stage];
      if (!statuses) throw new BadRequestException('Invalid stage');
      and.push({ status: { in: [...statuses] } });
    }
    if (params.cancellationRequested)
      and.push({
        order_cancellation_requests: { some: { status: 'REQUESTED' } },
      });
    const where: Prisma.ordersWhereInput = { AND: and };
    const include = {
      quotes_orders_current_quote_idToquotes: true,
      _count: { select: { ring_items: true } },
      order_cancellation_requests: {
        orderBy: { requested_at: 'desc' },
        take: 1,
      },
    } satisfies Prisma.ordersInclude;

    let rows: Prisma.ordersGetPayload<{ include: typeof include }>[];
    let total: number;
    if (params.sort === 'urgency') {
      // Work bucket first (the nextAction priority), then the oldest order first.
      const buckets = [
        ...URGENCY_BUCKETS.map((bucket, index) => ({
          AND: [
            where,
            bucket.inside,
            ...URGENCY_BUCKETS.slice(0, index).map(({ outside }) => outside),
          ],
        })),
        { AND: [where, ...URGENCY_BUCKETS.map(({ outside }) => outside)] },
      ];
      const counts = await Promise.all(
        buckets.map((bucket) => this.prisma.orders.count({ where: bucket })),
      );
      total = counts.reduce((sum, count) => sum + count, 0);
      rows = [];
      let offset = skip;
      for (const [index, bucket] of buckets.entries()) {
        if (rows.length >= limit) break;
        if (offset >= counts[index]) {
          offset -= counts[index];
          continue;
        }
        rows.push(
          ...(await this.prisma.orders.findMany({
            where: bucket,
            skip: offset,
            take: limit - rows.length,
            orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
            include,
          })),
        );
        offset = 0;
      }
    } else {
      [rows, total] = await Promise.all([
        this.prisma.orders.findMany({
          where,
          skip,
          take: limit,
          orderBy: { created_at: 'desc' },
          include,
        }),
        this.prisma.orders.count({ where }),
      ]);
    }

    const [paid, refunds] = await Promise.all([
      this.paidAmounts(rows.map(({ id }) => id)),
      this.refundsAwaitingConfirmation(
        rows
          .filter(
            (o) =>
              o.order_cancellation_requests[0]?.status === 'REFUND_PENDING',
          )
          .map(({ id }) => id),
      ),
    ]);
    return {
      items: rows.map((o) => ({
        ...toOrderListItemRecord(o),
        attentionReason: o.payment_attention_reason ?? undefined,
        cancellationOpen: OPEN_CANCELLATION_STATUSES.includes(
          o.order_cancellation_requests[0]?.status ?? '',
        ),
        refundAwaitingConfirmation: refunds.has(o.id),
        paidAmount: paid.get(o.id) ?? 0,
      })),
      total,
      page,
      limit,
    };
  }

  /** confirm-refund-queue: orders of the page with a refund the Manager can confirm (one query). */
  private async refundsAwaitingConfirmation(orderIds: readonly string[]) {
    if (!orderIds.length) return new Set<string>();
    const rows = await this.prisma.payment_transactions.findMany({
      where: { order_id: { in: [...orderIds] }, ...REFUND_WITH_EVIDENCE },
      select: { order_id: true },
    });
    return new Set(
      rows.flatMap(({ order_id }) => (order_id ? [order_id] : [])),
    );
  }

  /** order-list-actions: succeeded payments minus succeeded refunds, per order (one query). */
  private async paidAmounts(orderIds: readonly string[]) {
    const paid = new Map<string, number>();
    if (!orderIds.length) return paid;
    const sums = await this.prisma.payment_transactions.groupBy({
      by: ['order_id', 'transaction_type'],
      where: { order_id: { in: [...orderIds] }, status: 'SUCCEEDED' },
      _sum: { amount: true },
    });
    for (const row of sums) {
      if (!row.order_id) continue;
      const amount = row._sum.amount?.toNumber() ?? 0;
      const sign = row.transaction_type === 'REFUND' ? -1 : 1;
      paid.set(row.order_id, (paid.get(row.order_id) ?? 0) + sign * amount);
    }
    return paid;
  }

  /**
   * order-list-actions: business events of one order recorded in Commerce, oldest first. Only
   * real records; no free text (reasons may carry personal data), only codes and amounts.
   */
  async listAdminOrderEvents(
    orderId: string,
  ): Promise<AdminOrderEvent[] | undefined> {
    const order = await this.prisma.orders.findUnique({
      where: { id: orderId },
      select: {
        created_at: true,
        cancelled_at: true,
        fulfillment_mode_changed_at: true,
        fulfillment_mode_change_reason: true,
        payment_transactions: {
          where: { status: 'SUCCEEDED' },
          select: {
            transaction_type: true,
            payment_stage: true,
            amount: true,
            completed_at: true,
            requested_at: true,
          },
        },
        quotes_quotes_order_idToorders: {
          select: {
            quote_type: true,
            issued_at: true,
            accepted_at: true,
            rejected_at: true,
          },
        },
        order_cancellation_requests: {
          select: {
            status: true,
            requested_at: true,
            decided_at: true,
            decided_by_user_id: true,
            approved_cost: true,
          },
        },
      },
    });
    if (!order) return undefined;
    const events: AdminOrderEvent[] = [
      {
        at: order.created_at.toISOString(),
        type: 'ORDER_CREATED',
        actorRole: 'CUSTOMER',
      },
    ];
    for (const payment of order.payment_transactions)
      events.push({
        at: (payment.completed_at ?? payment.requested_at).toISOString(),
        type:
          payment.transaction_type === 'REFUND'
            ? 'REFUND_SUCCEEDED'
            : 'PAYMENT_SUCCEEDED',
        amount: payment.amount.toNumber(),
        detail: payment.payment_stage,
      });
    for (const quote of order.quotes_quotes_order_idToorders) {
      if (quote.issued_at)
        events.push({
          at: quote.issued_at.toISOString(),
          type: 'QUOTE_ISSUED',
          detail: quote.quote_type,
        });
      if (quote.accepted_at)
        events.push({
          at: quote.accepted_at.toISOString(),
          type: 'QUOTE_ACCEPTED',
          actorRole: 'CUSTOMER',
          detail: quote.quote_type,
        });
      if (quote.rejected_at)
        events.push({
          at: quote.rejected_at.toISOString(),
          type: 'QUOTE_REJECTED',
          actorRole: 'CUSTOMER',
          detail: quote.quote_type,
        });
    }
    for (const request of order.order_cancellation_requests) {
      events.push({
        at: request.requested_at.toISOString(),
        type: 'CANCELLATION_REQUESTED',
      });
      if (request.decided_at)
        events.push({
          at: request.decided_at.toISOString(),
          type:
            request.status === 'REJECTED'
              ? 'CANCELLATION_REJECTED'
              : 'CANCELLATION_APPROVED',
          actorRole: 'MANAGER',
          ...(request.decided_by_user_id && {
            actorUserId: request.decided_by_user_id,
          }),
          ...(request.approved_cost && {
            amount: request.approved_cost.toNumber(),
          }),
        });
    }
    if (order.fulfillment_mode_changed_at)
      events.push({
        at: order.fulfillment_mode_changed_at.toISOString(),
        type: 'FULFILLMENT_MODE_CHANGED',
        ...(order.fulfillment_mode_change_reason && {
          detail: order.fulfillment_mode_change_reason,
        }),
      });
    if (order.cancelled_at)
      events.push({
        at: order.cancelled_at.toISOString(),
        type: 'ORDER_CANCELLED',
      });
    return events.sort((a, b) => a.at.localeCompare(b.at));
  }

  /** order-list-actions: the size of each Manager work queue (the same conditions as needsAction). */
  /** order-stage-filter: orders per stage (one grouped query). */
  async countAdminOrderStages(): Promise<Record<string, number>> {
    const rows = await this.prisma.orders.groupBy({
      by: ['status'],
      _count: { _all: true },
    });
    const counts: Record<string, number> = {};
    for (const [stage, statuses] of Object.entries(ADMIN_ORDER_STAGES))
      counts[stage] = rows
        .filter(({ status }) =>
          (statuses as readonly string[]).includes(status),
        )
        .reduce((sum, row) => sum + row._count._all, 0);
    return counts;
  }

  async countAdminOrderActions(): Promise<Record<string, number>> {
    const entries = await Promise.all(
      Object.entries(NEEDS_ACTION_WHERE).map(
        async ([code, where]) =>
          [code, await this.prisma.orders.count({ where })] as const,
      ),
    );
    return Object.fromEntries(entries);
  }

  async findAdminOrderById(
    orderId: string,
  ): Promise<OrderingDetailRecord | undefined> {
    const row = await this.prisma.orders.findUnique({
      where: { id: orderId },
      include: ORDER_WITH_RELATIONS_INCLUDE,
    });
    return row ? toOrderDetailRecord(row) : undefined;
  }

  async qualifiesForMemoryContents(
    ringItemId: string,
    customerIdentityId: string,
  ): Promise<boolean> {
    const ring = await this.prisma.ring_items.findFirst({
      where: {
        id: ringItemId,
        orders: { owner_customer_identity_id: customerIdentityId },
        ring_item_versions_ring_items_current_version_idToring_item_versions: {
          memory_enabled: true,
          personalization_package: { in: ['FINGERPRINT', 'SOUNDWAVE'] },
        },
      },
      select: { order_id: true },
    });
    if (!ring) return false;
    const order = await this.findOrderPersonalizationContext(ring.order_id);
    return Boolean(
      order?.ownerCustomerIdentityId === customerIdentityId && order.p1Paid,
    );
  }

  async findOrderPersonalizationContext(
    orderId: string,
  ): Promise<OrderingPersonalizationContextRecord | undefined> {
    const order = await this.prisma.orders.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        owner_customer_identity_id: true,
        status: true,
        source_plan_mode: true,
        payment_transactions: { where: { status: 'SUCCEEDED' } },
        // C2: an approved cancellation stops personalization work (consent, capture, upload).
        order_cancellation_requests: {
          where: { status: { in: ['PROCESSING', 'REFUND_PENDING'] } },
          select: { id: true },
          take: 1,
        },
        quotes_quotes_order_idToorders: {
          where: { quote_type: 'PROVISIONAL' },
          orderBy: { version_no: 'desc' },
          take: 1,
          select: { id: true, currency: true, total_amount: true },
        },
        ring_items: {
          orderBy: { item_no: 'asc' },
          select: {
            id: true,
            item_no: true,
            current_version_id: true,
            ring_item_versions_ring_items_current_version_idToring_item_versions:
              {
                select: {
                  id: true,
                  personalization_package: true,
                  status: true,
                  version_no: true,
                  revision_kind: true,
                  customer_confirmed_at: true,
                  template_variant_id: true,
                  template_variants: {
                    select: {
                      ring_template_id: true,
                      ring_templates: { select: { code: true } },
                    },
                  },
                },
              },
          },
        },
      },
    });

    if (!order) {
      return undefined;
    }

    const [depositQuote] = order.quotes_quotes_order_idToorders;
    const depositTarget = depositQuote
      ? Math.round(Number(depositQuote.total_amount) * 0.3)
      : 0;
    const p1Paid =
      depositQuote &&
      depositTarget > 0 &&
      !['AWAITING_P1', 'CANCELLED', 'EXPIRED_UNPAID'].includes(order.status) &&
      order.order_cancellation_requests.length === 0 &&
      resolvePaymentCredit(
        order.payment_transactions.map((row) =>
          toPaymentTransactionRecord(row),
        ),
        depositQuote,
        new Set(['DEPOSIT_P1']),
        true,
      ) >= depositTarget;

    return {
      id: order.id,
      ownerCustomerIdentityId: order.owner_customer_identity_id,
      status: order.status,
      sourcePlanMode: order.source_plan_mode,
      p1Paid: p1Paid === true,
      ringItems: order.ring_items.map((item) => {
        const ver =
          item.ring_item_versions_ring_items_current_version_idToring_item_versions;
        return {
          ringItemId: item.id,
          itemNo: item.item_no,
          currentVersionId: item.current_version_id || ver?.id || '',
          personalizationPackage: ver?.personalization_package || 'NONE',
          versionStatus: ver?.status || 'DRAFT',
          ...(ver
            ? {
                versionNo: ver.version_no,
                revisionKind: ver.revision_kind,
                templateVariantId: ver.template_variant_id,
                ringTemplateId: ver.template_variants.ring_template_id,
                templateCode: ver.template_variants.ring_templates.code,
                ...(ver.customer_confirmed_at
                  ? {
                      customerConfirmedAt:
                        ver.customer_confirmed_at.toISOString(),
                    }
                  : {}),
              }
            : {}),
        };
      }),
    };
  }

  private async lockOrder(tx: Prisma.TransactionClient, orderId: string) {
    await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    const order = await tx.orders.findUnique({
      where: { id: orderId },
      select: { status: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  private async releaseOrderAllocations(
    tx: Prisma.TransactionClient,
    orderId: string,
  ): Promise<void> {
    const items = await tx.ring_items.findMany({
      where: { order_id: orderId },
      select: { id: true },
    });
    const ringItemIds = items.map(({ id }) => id);
    if (!ringItemIds.length) return;
    await releaseCertifiedGemstoneAssignments(
      tx,
      ringItemIds,
      ['HOLD', 'RESERVED'],
      'Order cancelled',
    );
    await releaseOrderStockLotAllocations(tx, ringItemIds);
  }

  private async assertNoCancellationPayments(
    tx: Prisma.TransactionClient,
    orderId: string,
  ) {
    if (
      await tx.payment_transactions.findFirst({
        where: {
          order_id: orderId,
          transaction_type: 'PAYMENT',
          status: { in: ['PENDING', 'SUCCEEDED'] },
        },
        select: { id: true },
      })
    )
      throw new ConflictException(
        'Contact support to cancel an order with a confirmed or pending payment',
      );
  }

  async cancelOrder(
    orderId: string,
    reason?: string,
  ): Promise<{
    id: string;
    status: string;
    cancelledAt?: Date;
    cancellationReason?: string;
  }> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const order = await this.lockOrder(tx, orderId);
      assertOrderCancellable(order.status);
      await this.assertNoCancellationPayments(tx, orderId);
      await this.releaseOrderAllocations(tx, orderId);
      const cancelled = await tx.orders.update({
        where: { id: orderId },
        data: {
          status: 'CANCELLED',
          cancelled_at: new Date(),
          cancellation_reason: reason ?? null,
        },
      });
      await customerNotificationOutbox(tx).notify(
        orderCancelledNotice(cancelled),
      );
      return cancelled;
    });

    return {
      id: updated.id,
      status: updated.status,
      cancelledAt: updated.cancelled_at ?? undefined,
      cancellationReason: updated.cancellation_reason ?? undefined,
    };
  }
}

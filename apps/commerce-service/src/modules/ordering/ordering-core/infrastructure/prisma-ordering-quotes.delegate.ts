import {
  readClaimFeeLedger,
  reserveServiceFeeRefund,
} from './claim-fee-ledger';
import { requireActiveFeeRule } from '../../../shared/pricing/infrastructure/active-fee-rules';
import { scheduleOrderPaymentAction } from '../../../shared/order-payment-scheduling/infrastructure/prisma-order-payment-schedule';
import { p1DeadlineFrom } from '../domain/p1-payment-time';
import {
  BadRequestException,
  ConflictException,
  HttpException,
} from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { Prisma } from '../../../../../generated/legacy/client';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { extractMaintenancePlan } from '../../../design/cart/application/cart.mapper';
import {
  findCertifiedGemstoneAssignments,
  setCertifiedGemstoneAssignments,
} from '../../../inventory/inventory-core/infrastructure/prisma-certified-gemstone-allocations';
import { hasRingBlankStock } from '../../../inventory/inventory-core/infrastructure/prisma-stock-lot-allocations';
import { findActiveMaintenancePlanPriceVersion } from '../../../pricing/pricing-core/infrastructure/prisma-pricing.repository';
import type {
  FinalQuotePreviewItem,
  PreviewFinalQuoteResponse,
} from '@app/contracts';
import type {
  AllNoneFinalQuoteOutcome,
  AllNoneFinalQuoteReason,
  OrderingFinalConfirmationRecord,
  OrderingClaimQuotePaymentRecord,
  OrderingQuoteRecord,
} from '../application/ordering.repository';
import {
  resolveFinalQuotePreparationStatus,
  resolveFinalQuoteVersions,
} from '../application/ordering-state';
import {
  findFinalQuoteMaintenancePolicy,
  MAINTENANCE_PLAN_COMPONENT,
  readFinalQuoteMaintenancePlan,
  type FinalQuoteMaintenancePlan,
} from '../domain/final-quote-maintenance-plan';
import { computeQuoteRevision } from '../application/quote-revision';
import { finalQuoteReadyNotice } from '../application/customer-notifier.port';
import { customerNotificationOutbox } from './prisma-customer-notification-outbox';
import {
  toQuoteRecord,
  type QuoteWithItemsRow,
} from './prisma-ordering.mappers';
import { attachQuoteLineGemstones } from './quote-line-gemstones';
import {
  generateFinalQuoteCatalogInput,
  previewFinalQuoteCatalogLines,
  quoteAmount,
  verifyFinalQuoteCatalogLines,
  type FinalQuoteLine,
  type FinalQuoteLineInput,
} from './prisma-final-quote-price-lines';

function assertExpectedQuoteRevision(
  quote: Parameters<typeof toQuoteRecord>[0],
  expectedRevision: string | undefined,
): void {
  if (!expectedRevision) return;
  const current = computeQuoteRevision(toQuoteRecord(quote));
  if (current !== expectedRevision) {
    throw new ConflictException(`QUOTE_REVISION_CHANGED:${current}`);
  }
}

async function lockQuoteOrder(tx: Prisma.TransactionClient, orderId: string) {
  await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
  return tx.orders.findUnique({
    where: { id: orderId },
    select: {
      order_no: true,
      status: true,
      current_quote_id: true,
      owner_customer_identity_id: true,
    },
  });
}

async function lockQuoteRingItems(
  tx: Prisma.TransactionClient,
  orderId: string,
) {
  await tx.$queryRaw`
    SELECT id FROM ordering.ring_items WHERE order_id = ${orderId}::uuid
    ORDER BY id FOR NO KEY UPDATE
  `;
  await tx.$queryRaw`
    SELECT version.id
    FROM ordering.ring_item_versions AS version
    JOIN ordering.ring_items AS item ON item.current_version_id = version.id
    WHERE item.order_id = ${orderId}::uuid
    ORDER BY version.id FOR NO KEY UPDATE OF version
  `;
  return readQuoteRingItems(tx, orderId);
}

/** The ring items and current versions a Final Quote is built from (no row locks). */
async function readQuoteRingItems(
  tx: Prisma.TransactionClient,
  orderId: string,
) {
  const rows = await tx.ring_items.findMany({
    where: { order_id: orderId },
    select: {
      id: true,
      current_version_id: true,
      ring_item_versions_ring_items_current_version_idToring_item_versions: {
        select: {
          id: true,
          ring_item_id: true,
          status: true,
          version_no: true,
          customer_confirmed_at: true,
          personalization_package: true,
          template_variant_id: true,
          target_size: true,
          preview_snapshot_json: true,
          ring_item_version_gemstones: {
            select: {
              gemstone_slot_id: true,
              gemstone_slots: { select: { slot_index: true } },
              gemstone_option_id: true,
              certified_gemstone_id: true,
              gemstone_options: {
                select: { certified_required: true, name: true },
              },
              certified_gemstone: { select: { certificate_number: true } },
            },
          },
        },
      },
    },
  });

  return rows.map((item) => {
    const version =
      item.ring_item_versions_ring_items_current_version_idToring_item_versions;
    return {
      id: item.id,
      currentVersionId: item.current_version_id,
      version: version && {
        id: version.id,
        ringItemId: version.ring_item_id,
        status: version.status,
        versionNo: version.version_no,
        customerConfirmedAt: version.customer_confirmed_at,
        personalizationPackage: version.personalization_package,
        templateVariantId: version.template_variant_id,
        targetSize: Number(version.target_size),
        gemstones: version.ring_item_version_gemstones,
        previewSnapshotJson: version.preview_snapshot_json,
      },
    };
  });
}

function selectedMaintenancePlans(
  items: Awaited<ReturnType<typeof lockQuoteRingItems>>,
): Map<string, FinalQuoteMaintenancePlan> {
  const plans = new Map<string, FinalQuoteMaintenancePlan>();
  for (const { id, version } of items) {
    const planCode = extractMaintenancePlan(version?.previewSnapshotJson);
    if (!planCode || planCode === 'NONE') continue;
    const plan = findFinalQuoteMaintenancePolicy(planCode);
    if (!plan) {
      throw new ConflictException(
        'The selected maintenance plan is not supported',
      );
    }
    plans.set(id, plan);
  }
  return plans;
}

/** Pricing rules (Kiệt, 2026-12-11): the one delivery scope, the whole delivery area. */
export const DELIVERY_FEE_SCOPE = 'STORE_AREA';

/**
 * Pricing rules: the delivery fee of an order, from the ACTIVE DELIVERY_FEE rule of STORE_AREA
 * (409 PRICING_RULE_MISSING when none). A Store pickup is 0 and reads no rule. The amount and
 * the rule id are frozen on the quote. A deliveryAmount sent by the caller must equal it.
 */
async function deliveryFeeFor(
  tx: Prisma.TransactionClient,
  orderId: string,
  requested: number | undefined,
): Promise<{ amount: number; ruleId: string | null }> {
  const order = await tx.orders.findUnique({
    where: { id: orderId },
    select: { fulfillment_mode: true },
  });
  const fee =
    order?.fulfillment_mode === 'DELIVERY'
      ? await requireActiveFeeRule(tx, 'DELIVERY_FEE', DELIVERY_FEE_SCOPE)
      : undefined;
  const amount = fee?.amount ?? 0;
  if (requested !== undefined && requested !== amount)
    throw new BadRequestException(
      `DELIVERY_FEE_NOT_FROM_RULE: deliveryAmount must be omitted or equal ${amount}`,
    );
  return { amount, ruleId: fee?.id ?? null };
}

function calculateFinalQuoteAmounts(
  lines: readonly { line_amount: Prisma.Decimal }[],
  delivery: number | Prisma.Decimal,
  adjustment: number | Prisma.Decimal,
) {
  const subtotal = lines.reduce(
    (sum, line) => sum.add(line.line_amount),
    new Prisma.Decimal(0),
  );
  const deliveryAmount = quoteAmount(delivery);
  const adjustmentAmount = quoteAmount(adjustment);
  const total = subtotal.add(deliveryAmount).add(adjustmentAmount);
  if (total.isNegative()) {
    throw new BadRequestException('The final quote total cannot be negative');
  }
  return {
    subtotal_amount: subtotal,
    delivery_amount: deliveryAmount,
    adjustment_amount: adjustmentAmount,
    total_amount: total,
  };
}

async function buildFinalQuoteLines(
  tx: Prisma.TransactionClient,
  input: readonly FinalQuoteLineInput[],
  rings: Awaited<ReturnType<typeof lockQuoteRingItems>>,
  versions: Record<string, string>,
  maintenancePlans: ReadonlyMap<string, FinalQuoteMaintenancePlan>,
  currency: string,
) {
  const catalogItems = input.filter(
    ({ componentType }) =>
      componentType.trim().toUpperCase() !== MAINTENANCE_PLAN_COMPONENT,
  );
  if (currency !== 'VND') {
    throw new BadRequestException('Final quotes must use VND');
  }
  const at = new Date();
  const lines = await verifyFinalQuoteCatalogLines(
    tx,
    catalogItems,
    rings,
    versions,
    at,
  );
  for (const { ringItemId, plan, price } of await priceMaintenancePlans(
    tx,
    maintenancePlans,
    at,
  )) {
    lines.push({
      ring_item_id: ringItemId,
      component_type: MAINTENANCE_PLAN_COMPONENT,
      description: plan.planCode,
      quantity: 1,
      unit_amount: price.amount,
      line_amount: price.amount,
      price_source_type: 'PRICE_VERSION',
      price_version_id: price.id,
      metadata_json: {
        finalQuoteRingItemVersions: versions,
        maintenancePlan: { ...plan },
      },
    });
  }
  return lines;
}

async function priceMaintenancePlans(
  tx: Prisma.TransactionClient,
  maintenancePlans: ReadonlyMap<string, FinalQuoteMaintenancePlan>,
  at: Date,
) {
  const prices = new Map<string, { id: string; amount: Prisma.Decimal }>();
  const priced: {
    ringItemId: string;
    plan: FinalQuoteMaintenancePlan;
    price: { id: string; amount: Prisma.Decimal };
  }[] = [];
  for (const [ringItemId, plan] of maintenancePlans) {
    let price = prices.get(plan.planCode);
    if (!price) {
      const active = await findActiveMaintenancePlanPriceVersion(
        tx,
        plan.planCode,
        at,
      );
      if (!active) {
        throw new ConflictException(
          'No active VND price is configured for the selected maintenance plan',
        );
      }
      price = active;
      prices.set(plan.planCode, price);
    }
    priced.push({ ringItemId, plan, price });
  }
  return priced;
}

type FinalQuoteToPublish = Prisma.quotesGetPayload<{
  include: {
    quote_items: {
      include: { price_versions: { include: { price_items: true } } };
    };
  };
}>;

function assertFinalQuoteReadyToPublish(
  quote: FinalQuoteToPublish,
  maintenancePlans: ReadonlyMap<string, FinalQuoteMaintenancePlan>,
): void {
  const expectedPlans = new Map(maintenancePlans);
  for (const line of quote.quote_items) {
    if (
      line.component_type.trim().toUpperCase() !== MAINTENANCE_PLAN_COMPONENT
    ) {
      const price = line.price_versions;
      const verifiedSource =
        line.price_source_type === 'PRICE_VERSION'
          ? price?.currency === quote.currency &&
            line.unit_amount.equals(price.amount)
          : line.price_source_type === 'PRICING_RULE' &&
            line.pricing_rule_id !== null;
      if (
        !line.ring_item_id ||
        !verifiedSource ||
        !line.line_amount.equals(
          quoteAmount(line.unit_amount.mul(line.quantity)),
        )
      ) {
        throw new ConflictException(
          'Update the final quote to verify its catalog price lines',
        );
      }
      continue;
    }
    const plan = line.ring_item_id
      ? expectedPlans.get(line.ring_item_id)
      : undefined;
    const price = line.price_versions;
    if (
      line.component_type !== MAINTENANCE_PLAN_COMPONENT ||
      !line.ring_item_id ||
      !plan ||
      !isDeepStrictEqual(
        readFinalQuoteMaintenancePlan(line.metadata_json),
        plan,
      ) ||
      !price ||
      price.currency !== quote.currency ||
      price.price_items.price_type !== MAINTENANCE_PLAN_COMPONENT ||
      price.price_items.code !== `PLAN_${plan.planCode}` ||
      !line.quantity.equals(1) ||
      !line.unit_amount.equals(price.amount) ||
      !line.line_amount.equals(price.amount)
    ) {
      throw new ConflictException(
        'Update the final quote to refresh its maintenance plan lines',
      );
    }
    expectedPlans.delete(line.ring_item_id);
  }
  if (expectedPlans.size > 0) {
    throw new ConflictException(
      'Update the final quote to add its selected maintenance plan lines',
    );
  }

  const totals = calculateFinalQuoteAmounts(
    quote.quote_items,
    quote.delivery_amount,
    quote.adjustment_amount,
  );
  if (
    !quote.subtotal_amount.equals(totals.subtotal_amount) ||
    !quote.total_amount.equals(totals.total_amount)
  ) {
    throw new ConflictException(
      'Update the final quote to recalculate its totals',
    );
  }
}

async function assertFinalQuoteSnapshotMatches(
  tx: Prisma.TransactionClient,
  quoteId: string,
  versions: Record<string, string>,
): Promise<void> {
  const line = await tx.quote_items.findFirst({
    where: { quote_id: quoteId },
    orderBy: { id: 'asc' },
    select: { metadata_json: true },
  });
  const metadata = line?.metadata_json;
  const snapshot =
    metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? metadata.finalQuoteRingItemVersions
      : undefined;
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    Array.isArray(snapshot) ||
    Object.keys(snapshot).length !== Object.keys(versions).length ||
    Object.entries(versions).some(
      ([itemId, versionId]) => snapshot[itemId] !== versionId,
    )
  ) {
    throw new ConflictException(
      'The final quote does not match the current ring item versions. Create a new final quote.',
    );
  }
}

interface FinalQuoteDraftParams {
  requestId?: string;
  orderId: string;
  deliveryAmount?: number;
  adjustmentAmount?: number;
  currency?: string;
  validUntil?: string;
  staffUserId?: string;
  items: readonly FinalQuoteLineInput[];
}

/** Creates the DRAFT Final Quote. The caller holds the order row lock. */
export async function createFinalQuoteDraftInTransaction(
  tx: Prisma.TransactionClient,
  order: { order_no: string; status: string },
  params: FinalQuoteDraftParams,
) {
  const lockedItems = await lockQuoteRingItems(tx, params.orderId);
  const versions = resolveFinalQuoteVersions(
    order.status,
    'prepare',
    lockedItems,
  );
  const currency = params.currency?.trim().toUpperCase() || 'VND';
  const lines = await buildFinalQuoteLines(
    tx,
    params.items,
    lockedItems,
    versions,
    selectedMaintenancePlans(lockedItems),
    currency,
  );
  const delivery = await deliveryFeeFor(
    tx,
    params.orderId,
    params.deliveryAmount,
  );
  const amounts = calculateFinalQuoteAmounts(
    lines,
    delivery.amount,
    params.adjustmentAmount ?? 0,
  );

  const lastQuote = await tx.quotes.findFirst({
    where: { order_id: params.orderId, quote_type: 'FINAL' },
    orderBy: { version_no: 'desc' },
  });
  const versionNo = (lastQuote?.version_no ?? 0) + 1;
  const quoteNo = `QUO-${order.order_no}-F${versionNo}`;

  return tx.quotes.create({
    data: {
      ...(params.requestId ? { id: params.requestId } : {}),
      quote_no: quoteNo,
      order_id: params.orderId,
      quote_type: 'FINAL',
      version_no: versionNo,
      status: 'DRAFT',
      ...amounts,
      delivery_pricing_rule_id: delivery.ruleId,
      currency,
      valid_until: params.validUntil ? new Date(params.validUntil) : null,
      created_by_user_id: params.staffUserId ?? null,
      quote_items: { create: lines },
    },
    include: { quote_items: { orderBy: { created_at: 'asc' } } },
  });
}

/**
 * Publishes a DRAFT Final Quote (ISSUED). final-quote-pay-to-confirm (Kiệt, 2026-12-11): an FP/SW
 * order goes straight to AWAITING_P2 (paying P2 stands for the customer's confirmation, recorded
 * by acceptFinalQuoteByPaymentInTransaction); an All-NONE order still waits in
 * AWAITING_FINAL_CONFIRMATION for the customer.
 */
export async function publishFinalQuoteInTransaction(
  tx: Prisma.TransactionClient,
  orderId: string,
  quoteId: string,
  expectedRevision?: string,
) {
  const order = await lockQuoteOrder(tx, orderId);
  const existing = await tx.quotes.findFirst({
    where: {
      id: quoteId,
      order_id: orderId,
      quote_type: 'FINAL',
      status: 'DRAFT',
    },
    include: {
      quote_items: {
        include: { price_versions: { include: { price_items: true } } },
      },
    },
  });
  if (!order || !existing) {
    throw new ConflictException('The final quote can no longer be published');
  }
  assertExpectedQuoteRevision(existing, expectedRevision);
  const lockedItems = await lockQuoteRingItems(tx, orderId);
  const versions = resolveFinalQuoteVersions(
    order.status,
    'prepare',
    lockedItems,
  );
  await assertFinalQuoteSnapshotMatches(tx, quoteId, versions);
  assertFinalQuoteReadyToPublish(
    existing,
    selectedMaintenancePlans(lockedItems),
  );
  const quote = await tx.quotes.update({
    where: { id: quoteId },
    data: {
      status: 'ISSUED',
      issued_at: new Date(),
    },
    include: { quote_items: { orderBy: { created_at: 'asc' } } },
  });

  const personalized =
    resolveFinalQuotePreparationStatus(lockedItems) === 'DESIGN_IN_PROGRESS';
  await tx.orders.update({
    where: { id: orderId },
    data: {
      current_quote_id: quoteId,
      status: personalized ? 'AWAITING_P2' : 'AWAITING_FINAL_CONFIRMATION',
    },
  });
  if (personalized)
    await scheduleOrderPaymentAction(
      tx,
      orderId,
      'AWAITING_P2',
      new Date(),
      true,
    );

  return quote;
}

/**
 * final-quote-pay-to-confirm: once P2 of an FP/SW order is fully paid, accept its ISSUED Final
 * Quote and record the customer's Final Confirmation (the order owner, who paid). Runs inside the
 * Production Lock transaction, under the order lock. A quote that is already ACCEPTED (an order
 * confirmed before this rule) is left as it is. The caller owns the transaction.
 */
export async function acceptFinalQuoteByPaymentInTransaction(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<void> {
  const order = await tx.orders.findUnique({
    where: { id: orderId },
    select: {
      status: true,
      current_quote_id: true,
      owner_customer_identity_id: true,
    },
  });
  if (order?.status !== 'AWAITING_P2' || !order.current_quote_id) return;
  const quote = await tx.quotes.findUnique({
    where: { id: order.current_quote_id },
    select: { id: true, quote_type: true, status: true },
  });
  if (quote?.quote_type !== 'FINAL' || quote.status !== 'ISSUED') return;
  const items = await lockQuoteRingItems(tx, orderId);
  // The payment stands for the confirmation: same version checks as the customer's confirm.
  const versions = resolveFinalQuoteVersions(
    'AWAITING_FINAL_CONFIRMATION',
    'confirm',
    items,
  );
  await assertFinalQuoteSnapshotMatches(tx, quote.id, versions);
  const confirmedAt = new Date();
  const accepted = await tx.quotes.updateMany({
    where: { id: quote.id, order_id: orderId, status: 'ISSUED' },
    data: {
      status: 'ACCEPTED',
      accepted_by_customer_identity_id: order.owner_customer_identity_id,
      accepted_at: confirmedAt,
    },
  });
  if (accepted.count !== 1)
    throw new ConflictException('The final quote can no longer be accepted');
  await tx.final_confirmations.updateMany({
    where: { order_id: orderId, status: 'ACTIVE' },
    data: {
      status: 'INVALIDATED',
      invalidated_at: confirmedAt,
      invalidation_reason: 'Superseded by new confirmation',
    },
  });
  // final-quote-two-step: the paid P2 also confirms each ring's design (it skipped Confirm design).
  await tx.ring_item_versions.updateMany({
    where: { id: { in: Object.values(versions) }, customer_confirmed_at: null },
    data: { customer_confirmed_at: confirmedAt },
  });
  await tx.final_confirmations.create({
    data: {
      order_id: orderId,
      quote_id: quote.id,
      confirmed_by_customer_identity_id: order.owner_customer_identity_id,
      status: 'ACTIVE',
      confirmed_at: confirmedAt,
      final_confirmation_items: {
        create: Object.entries(versions).map(
          ([ring_item_id, ring_item_version_id]) => ({
            ring_item_id,
            ring_item_version_id,
          }),
        ),
      },
    },
  });
}

/** Thrown when the confirmed certified stones cannot move to RESERVED. */
export class CertifiedStoneUnavailableConflict extends ConflictException {}

/** Accepts the ISSUED Final Quote and records the confirmation. The caller owns the transaction. */
export async function confirmFinalQuoteInTransaction(
  tx: Prisma.TransactionClient,
  orderId: string,
  quoteId: string,
  customerIdentityId: string,
) {
  const order = await lockQuoteOrder(tx, orderId);
  if (
    !order ||
    order.current_quote_id !== quoteId ||
    order.owner_customer_identity_id !== customerIdentityId
  ) {
    throw new ConflictException(
      'This quote is no longer the active final quote',
    );
  }
  const items = await lockQuoteRingItems(tx, orderId);
  const existing = await tx.final_confirmations.findFirst({
    where: {
      order_id: orderId,
      quote_id: quoteId,
      status: 'ACTIVE',
      confirmed_by_customer_identity_id: customerIdentityId,
      quotes: { quote_type: 'FINAL', status: 'ACCEPTED' },
    },
    include: { final_confirmation_items: true },
  });
  const allNone = items.every(
    (item) => item.version?.personalizationPackage === 'NONE',
  );
  if (
    existing &&
    (order.status === (allNone ? 'AWAITING_P1' : 'AWAITING_P2') ||
      // Orders confirmed before the All-NONE P1 rule can still be waiting for their lock.
      (allNone && order.status === 'AWAITING_FINAL_CONFIRMATION') ||
      [
        'PRODUCTION_AUTHORIZED',
        'IN_PRODUCTION',
        'READY_FOR_HANDOVER',
        'COMPLETED',
      ].includes(order.status)) &&
    items.length > 0 &&
    existing.final_confirmation_items.length === items.length &&
    items.every(
      (item) =>
        item.version &&
        existing.final_confirmation_items.some(
          (row) =>
            row.ring_item_id === item.id &&
            row.ring_item_version_id === item.currentVersionId,
        ),
    )
  ) {
    return {
      confirmation: existing,
      ringItems: items,
      nextOrderStatus: order.status,
    };
  }
  const versions = resolveFinalQuoteVersions(order.status, 'confirm', items);
  await assertFinalQuoteSnapshotMatches(tx, quoteId, versions);

  const confirmedAt = new Date();
  const accepted = await tx.quotes.updateMany({
    where: {
      id: quoteId,
      order_id: orderId,
      quote_type: 'FINAL',
      status: 'ISSUED',
    },
    data: {
      status: 'ACCEPTED',
      accepted_by_customer_identity_id: customerIdentityId,
      accepted_at: confirmedAt,
    },
  });
  if (accepted.count !== 1)
    throw new ConflictException('The final quote can no longer be accepted');

  await tx.final_confirmations.updateMany({
    where: { order_id: orderId, status: 'ACTIVE' },
    data: {
      status: 'INVALIDATED',
      invalidated_at: new Date(),
      invalidation_reason: 'Superseded by new confirmation',
    },
  });

  const confirmationItems = items.flatMap((r) =>
    r.currentVersionId
      ? [
          {
            ring_item_id: r.id,
            ring_item_version_id: r.currentVersionId,
          },
        ]
      : [],
  );

  if (!items.length || confirmationItems.length !== items.length) {
    throw new ConflictException('An order item is missing its current version');
  }

  const created = await tx.final_confirmations.create({
    data: {
      order_id: orderId,
      quote_id: quoteId,
      confirmed_by_customer_identity_id: customerIdentityId,
      status: 'ACTIVE',
      confirmed_at: confirmedAt,
      final_confirmation_items: {
        create: confirmationItems,
      },
    },
    include: { final_confirmation_items: true },
  });

  if (allNone) {
    const assignments = await findCertifiedGemstoneAssignments(
      tx,
      confirmationItems.map(({ ring_item_version_id }) => ring_item_version_id),
    );
    if (
      !assignments ||
      !(await setCertifiedGemstoneAssignments(tx, assignments, 'RESERVED'))
    ) {
      throw new CertifiedStoneUnavailableConflict(
        'One or more certified gemstones are no longer available for this quote',
      );
    }
  }

  // All-NONE pays P1 (30%) before the Production Lock; FP/SW pay P2 (to 70%).
  const nextOrderStatus = allNone ? 'AWAITING_P1' : 'AWAITING_P2';
  await tx.orders.update({
    where: { id: orderId },
    data: { status: nextOrderStatus },
  });
  if (nextOrderStatus === 'AWAITING_P1') {
    // The 24h P1 window starts when the customer confirms this Final Quote.
    await scheduleOrderPaymentAction(
      tx,
      orderId,
      'AWAITING_P1',
      p1DeadlineFrom(confirmedAt),
      true,
    );
  }
  if (nextOrderStatus === 'AWAITING_P2') {
    await scheduleOrderPaymentAction(
      tx,
      orderId,
      'AWAITING_P2',
      new Date(),
      true,
    );
  }

  return { confirmation: created, ringItems: items, nextOrderStatus };
}

class AllNoneFinalQuoteFallback extends Error {
  constructor(readonly reason: AllNoneFinalQuoteReason) {
    super(reason);
  }
}

/**
 * All-NONE checkout: inside the order-creating transaction, issue the Final Quote from the
 * current prices (free delivery), accept it and record the customer confirmation by reusing the
 * normal create, publish and confirm steps. If the order cannot be confirmed because a price or
 * blank stock is unavailable or a certified stone cannot be reserved, everything this call wrote
 * is rolled back to a savepoint and the order stays PENDING_FINAL_QUOTE for the Manager.
 * A total different from expectedTotal throws 409 PRICE_CHANGED:<total> and rolls back the order.
 */
export async function issueAllNoneFinalQuoteInTransaction(
  tx: Prisma.TransactionClient,
  params: {
    orderId: string;
    customerIdentityId: string;
    expectedTotal: number;
  },
): Promise<AllNoneFinalQuoteOutcome> {
  const order = await lockQuoteOrder(tx, params.orderId);
  if (!order) throw new ConflictException('The order was not created');
  const rings = await lockQuoteRingItems(tx, params.orderId);
  const variantIds = rings.flatMap(({ version }) =>
    version ? [version.templateVariantId] : [],
  );
  if (!(await hasRingBlankStock(tx, variantIds))) {
    return { status: 'PENDING_MANAGER', reason: 'STOCK_UNAVAILABLE' };
  }
  await tx.$executeRaw`SAVEPOINT all_none_final_quote`;
  try {
    let draft: Awaited<ReturnType<typeof createFinalQuoteDraftInTransaction>>;
    try {
      draft = await createFinalQuoteDraftInTransaction(tx, order, {
        orderId: params.orderId,
        items: await generateFinalQuoteCatalogInput(tx, rings, new Date()),
      });
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw new AllNoneFinalQuoteFallback('PRICE_UNAVAILABLE');
      }
      throw error;
    }
    if (!draft.total_amount.equals(params.expectedTotal)) {
      throw new ConflictException(
        `PRICE_CHANGED:${draft.total_amount.toFixed()}`,
      );
    }
    await publishFinalQuoteInTransaction(tx, params.orderId, draft.id);
    const confirmed = await confirmFinalQuoteInTransaction(
      tx,
      params.orderId,
      draft.id,
      params.customerIdentityId,
    );
    return {
      status: 'CONFIRMED',
      quoteId: draft.id,
      confirmationId: confirmed.confirmation.id,
      nextOrderStatus: confirmed.nextOrderStatus,
      totalAmount: Number(draft.total_amount),
    };
  } catch (error: unknown) {
    const reason =
      error instanceof AllNoneFinalQuoteFallback
        ? error.reason
        : error instanceof CertifiedStoneUnavailableConflict
          ? 'CERTIFIED_STONE_UNAVAILABLE'
          : undefined;
    if (!reason) throw error;
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT all_none_final_quote`;
    return { status: 'PENDING_MANAGER', reason };
  }
}

export class PrismaOrderingQuotesDelegate {
  constructor(private readonly prisma: LegacyPrismaService) {}

  private async withGemstones(row: QuoteWithItemsRow) {
    const [record] = await attachQuoteLineGemstones(
      this.prisma,
      [row],
      [toQuoteRecord(row)],
    );
    return record;
  }

  async listOrderQuotes(
    orderId: string,
    actorId: string,
    guestEmail?: string,
  ): Promise<OrderingQuoteRecord[] | undefined> {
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

    const quotes = await this.prisma.quotes.findMany({
      where: { order_id: orderId },
      orderBy: { version_no: 'desc' },
      include: { quote_items: { orderBy: { created_at: 'asc' } } },
    });

    return attachQuoteLineGemstones(
      this.prisma,
      quotes,
      quotes.map((q) => toQuoteRecord(q)),
    );
  }

  async createFinalQuote(params: {
    requestId?: string;
    orderId: string;
    deliveryAmount?: number;
    adjustmentAmount?: number;
    currency?: string;
    validUntil?: string;
    staffUserId?: string;
    items: readonly FinalQuoteLineInput[];
  }): Promise<OrderingQuoteRecord | undefined> {
    const created = await this.prisma.$transaction(async (tx) => {
      const order = await lockQuoteOrder(tx, params.orderId);
      if (!order) {
        return undefined;
      }

      if (params.requestId) {
        // The order row lock serializes same-request creates, so this read is final.
        const replay = await tx.quotes.findUnique({
          where: { id: params.requestId },
          include: { quote_items: { orderBy: { created_at: 'asc' } } },
        });
        if (replay) {
          const sameValidUntil = params.validUntil
            ? replay.valid_until?.getTime() ===
              new Date(params.validUntil).getTime()
            : replay.valid_until === null;
          if (
            replay.order_id !== params.orderId ||
            replay.quote_type !== 'FINAL' ||
            (params.deliveryAmount !== undefined &&
              Number(replay.delivery_amount) !== params.deliveryAmount) ||
            Number(replay.adjustment_amount) !==
              (params.adjustmentAmount ?? 0) ||
            !sameValidUntil ||
            (params.currency?.trim().toUpperCase() || 'VND') !==
              replay.currency.trim()
          ) {
            throw new ConflictException('REQUEST_ID_IN_USE');
          }
          return replay;
        }
      }

      return createFinalQuoteDraftInTransaction(tx, order, params);
    });

    return created ? this.withGemstones(created) : undefined;
  }

  /**
   * Read-only preview of what createFinalQuote validates: same eligibility gate, same pricing
   * pass. No row locks and no writes.
   */
  async previewFinalQuote(
    orderId: string,
  ): Promise<PreviewFinalQuoteResponse | undefined> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.orders.findUnique({
        where: { id: orderId },
        select: { status: true },
      });
      if (!order) return undefined;
      const rings = await readQuoteRingItems(tx, orderId);
      resolveFinalQuoteVersions(order.status, 'prepare', rings);
      const at = new Date();
      const catalog = await previewFinalQuoteCatalogLines(tx, rings, at);
      const maintenance = await priceMaintenancePlans(
        tx,
        selectedMaintenancePlans(rings),
        at,
      );
      const items = catalog.map((line): FinalQuotePreviewItem => ({
        ringItemId: line.ringItemId,
        componentType: line.componentType,
        quantity: 1,
        unitAmount: line.unitAmount,
        lineAmount: line.unitAmount,
        priceSourceType: line.priceSourceType,
        ...(line.gemstone
          ? {
              gemstone: { ringItemId: line.ringItemId, ...line.gemstone },
            }
          : {}),
      }));
      const maintenanceItems = maintenance.map(
        ({ ringItemId, plan, price }): FinalQuotePreviewItem => ({
          ringItemId,
          componentType: MAINTENANCE_PLAN_COMPONENT,
          description: plan.planCode,
          quantity: 1,
          unitAmount: price.amount.toNumber(),
          lineAmount: price.amount.toNumber(),
          priceSourceType: 'PRICE_VERSION',
        }),
      );
      const delivery = await deliveryFeeFor(tx, orderId, undefined);
      const amounts = calculateFinalQuoteAmounts(
        [...items, ...maintenanceItems].map(({ lineAmount }) => ({
          line_amount: new Prisma.Decimal(lineAmount),
        })),
        delivery.amount,
        0,
      );
      return {
        orderId,
        currency: 'VND',
        items,
        maintenanceItems,
        subtotalAmount: amounts.subtotal_amount.toNumber(),
        deliveryAmount: amounts.delivery_amount.toNumber(),
        adjustmentAmount: amounts.adjustment_amount.toNumber(),
        totalAmount: amounts.total_amount.toNumber(),
      };
    });
  }

  async findQuoteById(
    orderId: string,
    quoteId: string,
  ): Promise<OrderingQuoteRecord | undefined> {
    const row = await this.prisma.quotes.findFirst({
      where: { id: quoteId, order_id: orderId },
      include: { quote_items: { orderBy: { created_at: 'asc' } } },
    });
    return row ? this.withGemstones(row) : undefined;
  }

  async updateFinalQuote(params: {
    expectedRevision?: string;
    orderId: string;
    quoteId: string;
    deliveryAmount?: number;
    adjustmentAmount?: number;
    validUntil?: string;
    staffUserId?: string;
    items?: readonly FinalQuoteLineInput[];
  }): Promise<OrderingQuoteRecord> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const order = await lockQuoteOrder(tx, params.orderId);
      const existing = await tx.quotes.findFirst({
        where: {
          id: params.quoteId,
          order_id: params.orderId,
          quote_type: 'FINAL',
          status: 'DRAFT',
        },
        include: { quote_items: true },
      });
      if (!order || !existing) {
        throw new ConflictException('The final quote can no longer be edited');
      }
      assertExpectedQuoteRevision(existing, params.expectedRevision);

      const lockedItems = await lockQuoteRingItems(tx, params.orderId);
      const versions = resolveFinalQuoteVersions(
        order.status,
        'prepare',
        lockedItems,
      );
      await assertFinalQuoteSnapshotMatches(tx, params.quoteId, versions);

      let replacementLines: FinalQuoteLine[] | undefined;
      if (params.items && params.items.length > 0) {
        replacementLines = await buildFinalQuoteLines(
          tx,
          params.items,
          lockedItems,
          versions,
          selectedMaintenancePlans(lockedItems),
          existing.currency,
        );
      } else if (
        existing.quote_items.some(
          ({ price_source_type }) => price_source_type === 'MANUAL',
        )
      ) {
        throw new ConflictException(
          'Update the final quote with verified catalog price lines',
        );
      }
      // A DRAFT is re-priced with the rule in force now.
      const delivery = await deliveryFeeFor(
        tx,
        params.orderId,
        params.deliveryAmount,
      );
      const amounts = calculateFinalQuoteAmounts(
        replacementLines ?? existing.quote_items,
        delivery.amount,
        params.adjustmentAmount ?? existing.adjustment_amount,
      );

      if (replacementLines) {
        await tx.quote_items.deleteMany({
          where: { quote_id: params.quoteId },
        });
        await tx.quote_items.createMany({
          data: replacementLines.map((line) => ({
            ...line,
            quote_id: params.quoteId,
          })),
        });
      }

      return tx.quotes.update({
        where: { id: params.quoteId },
        data: {
          ...amounts,
          delivery_pricing_rule_id: delivery.ruleId,
          ...(params.validUntil !== undefined
            ? { valid_until: new Date(params.validUntil) }
            : {}),
        },
        include: { quote_items: { orderBy: { created_at: 'asc' } } },
      });
    });

    return this.withGemstones(updated);
  }

  async publishFinalQuote(
    orderId: string,
    quoteId: string,
    expectedRevision?: string,
  ): Promise<OrderingQuoteRecord> {
    const published = await this.prisma.$transaction(async (tx) => {
      const quote = await publishFinalQuoteInTransaction(
        tx,
        orderId,
        quoteId,
        expectedRevision,
      );
      // DRAFT -> ISSUED by the Manager: the customer has a final quote to confirm.
      await customerNotificationOutbox(tx).notify(
        finalQuoteReadyNotice(orderId.toLowerCase(), quote.id),
      );
      return quote;
    });

    return this.withGemstones(published);
  }

  async confirmFinalQuote(
    orderId: string,
    quoteId: string,
    customerIdentityId: string,
  ): Promise<OrderingFinalConfirmationRecord & { nextOrderStatus: string }> {
    const { confirmation, ringItems, nextOrderStatus } =
      await this.prisma.$transaction((tx) =>
        confirmFinalQuoteInTransaction(
          tx,
          orderId,
          quoteId,
          customerIdentityId,
        ),
      );

    return {
      id: confirmation.id,
      orderId: confirmation.order_id,
      quoteId: confirmation.quote_id,
      nextOrderStatus,
      quoteNo: '',
      quoteTotalAmount: 0,
      confirmedByCustomerIdentityId:
        confirmation.confirmed_by_customer_identity_id,
      status: confirmation.status,
      confirmedAt: confirmation.confirmed_at,
      items: confirmation.final_confirmation_items.map((i) => {
        const item = ringItems.find((r) => r.id === i.ring_item_id);
        const ver = item?.version;
        return {
          id: i.id,
          ringItemId: i.ring_item_id,
          ringItemVersionId: i.ring_item_version_id,
          versionNo: ver?.versionNo ?? 1,
        };
      }),
    };
  }

  async rejectFinalQuote(
    orderId: string,
    quoteId: string,
    reason: string,
    customerIdentityId: string,
  ): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      const order = await lockQuoteOrder(tx, orderId);
      if (
        !['AWAITING_FINAL_CONFIRMATION', 'AWAITING_P2'].includes(
          order?.status ?? '',
        ) ||
        order?.current_quote_id !== quoteId
      ) {
        throw new ConflictException(
          'This quote is no longer the active final quote',
        );
      }
      // final-quote-pay-to-confirm: an FP/SW Final Quote may be rejected in AWAITING_P2 until a
      // P2 payment starts (the ISSUED check below also refuses an already accepted quote).
      if (
        order.status === 'AWAITING_P2' &&
        (await tx.payment_transactions.findFirst({
          where: {
            order_id: orderId,
            payment_stage: 'MILESTONE_P2',
            transaction_type: 'PAYMENT',
            status: { in: ['PENDING', 'SUCCEEDED'] },
          },
          select: { id: true },
        }))
      ) {
        throw new ConflictException('P2_PAYMENT_STARTED');
      }

      const rejected = await tx.quotes.updateMany({
        where: {
          id: quoteId,
          order_id: orderId,
          quote_type: 'FINAL',
          status: 'ISSUED',
        },
        data: {
          status: 'REJECTED',
          rejection_reason: reason.trim(),
          rejected_at: new Date(),
          rejected_by_customer_identity_id: customerIdentityId,
        },
      });
      if (rejected.count !== 1)
        throw new ConflictException(
          'The final quote can no longer be rejected',
        );

      const status = resolveFinalQuotePreparationStatus(
        await lockQuoteRingItems(tx, orderId),
      );
      await tx.orders.update({
        where: { id: orderId },
        data: { status },
      });
      return status;
    });
  }

  async findFinalConfirmations(
    orderId: string,
  ): Promise<OrderingFinalConfirmationRecord[]> {
    const rows = await this.prisma.final_confirmations.findMany({
      where: { order_id: orderId },
      orderBy: { confirmed_at: 'desc' },
      include: {
        quotes: true,
        final_confirmation_items: {
          include: { ring_item_versions: true },
        },
      },
    });

    return rows.map((c) => ({
      id: c.id,
      orderId: c.order_id,
      quoteId: c.quote_id,
      quoteNo: c.quotes?.quote_no ?? '',
      quoteTotalAmount: c.quotes ? Number(c.quotes.total_amount) : 0,
      confirmedByCustomerIdentityId: c.confirmed_by_customer_identity_id,
      status: c.status,
      confirmedAt: c.confirmed_at,
      invalidatedAt: c.invalidated_at ?? undefined,
      invalidationReason: c.invalidation_reason ?? undefined,
      items: c.final_confirmation_items.map((i) => ({
        id: i.id,
        ringItemId: i.ring_item_id,
        ringItemVersionId: i.ring_item_version_id,
        versionNo: i.ring_item_versions?.version_no ?? 1,
      })),
    }));
  }

  async findClaimQuotes(claimId: string): Promise<OrderingQuoteRecord[]> {
    const rows = await this.prisma.quotes.findMany({
      where: { claim_id: claimId, quote_type: 'SERVICE' },
      include: { quote_items: { orderBy: { created_at: 'asc' } } },
      orderBy: { created_at: 'desc' },
    });
    const records = rows.map((q) => toQuoteRecord(q));
    const current = [...rows]
      .filter((q) => q.status !== 'DRAFT')
      .sort((a, b) => b.version_no - a.version_no)[0];
    if (!current) return records;
    // Same ledger and formula as the payment link (beginClaimPaymentAttempt):
    // amountDue = total - (successful PayOS payments - pending/succeeded refunds).
    const ledger = await readClaimFeeLedger(this.prisma, claimId);
    const sum = (rows: readonly { amount: Prisma.Decimal }[]) =>
      rows.reduce(
        (total, row) => total.plus(row.amount),
        new Prisma.Decimal(0),
      );
    const otherVersions = (row: { quote_id: string | null }) =>
      row.quote_id !== current.id;
    const carriedOver = sum(ledger.paid.filter(otherVersions)).minus(
      sum(ledger.refunds.filter(otherVersions)),
    );
    const claimPayment = {
      paidAmount: sum(ledger.paid).toNumber(),
      carriedOverAmount: Prisma.Decimal.max(carriedOver, 0).toNumber(),
      amountDue: Prisma.Decimal.max(
        current.total_amount.minus(ledger.netCredit),
        0,
      ).toNumber(),
      pendingRefundAmount: sum(
        ledger.refunds.filter((row) => row.status === 'PENDING'),
      ).toNumber(),
    };
    return records.map((record) =>
      record.id === current.id ? { ...record, claimPayment } : record,
    );
  }

  async findClaimQuotePayments(
    claimId: string,
  ): Promise<readonly OrderingClaimQuotePaymentRecord[]> {
    const quotes = await this.prisma.quotes.findMany({
      where: { claim_id: claimId, quote_type: 'SERVICE' },
      select: { id: true },
    });
    const ledger = await readClaimFeeLedger(this.prisma, claimId);
    const sum = (rows: readonly { amount: Prisma.Decimal }[]) =>
      rows
        .reduce((total, row) => total.plus(row.amount), new Prisma.Decimal(0))
        .toNumber();
    return quotes.map(({ id }) => {
      const paid = ledger.paid.filter((row) => row.quote_id === id);
      const paidIds = new Set(paid.map((row) => row.id));
      const refunds = ledger.refunds.filter(
        (row) =>
          row.related_transaction_id !== null &&
          paidIds.has(row.related_transaction_id),
      );
      const pending = ledger.pending.filter((row) => row.quote_id === id);
      const paidAmount = sum(paid);
      const refundedAmount = sum(refunds);
      const pendingAmount = sum(pending);
      const paymentStatus =
        paidAmount > 0
          ? paidAmount - refundedAmount <= 0
            ? 'REFUNDED'
            : 'PAID'
          : pendingAmount > 0
            ? 'PENDING'
            : 'UNPAID';
      return {
        quoteId: id,
        paymentStatus,
        paidAmount,
        refundedAmount,
        pendingAmount,
      };
    });
  }

  async findClaimQuoteById(
    claimId: string,
    quoteId: string,
  ): Promise<OrderingQuoteRecord | undefined> {
    const row = await this.prisma.quotes.findFirst({
      where: { id: quoteId, claim_id: claimId },
      include: { quote_items: { orderBy: { created_at: 'asc' } } },
    });
    return row ? toQuoteRecord(row) : undefined;
  }

  async acceptClaimQuote(params: {
    decisionEventId: string;
    claimId: string;
    quoteId: string;
    customerIdentityId: string;
  }): Promise<OrderingQuoteRecord> {
    return this.prisma.$transaction(async (tx) => {
      const quote = await lockCurrentServiceQuote(tx, params.claimId);
      if (!quote || quote.id !== params.quoteId) {
        throw new ConflictException('The service quote is no longer current');
      }
      if (claimQuoteDecisionId(quote) !== params.decisionEventId)
        throw new ConflictException('The service quote decision was revised');
      if (quote.status === 'ACCEPTED') return toQuoteRecord(quote);
      const now = new Date();
      if (
        quote.status !== 'ISSUED' ||
        (quote.valid_until && quote.valid_until <= now)
      ) {
        throw new ConflictException(
          'The service quote can no longer be accepted',
        );
      }
      const updated = await tx.quotes.update({
        where: { id: quote.id },
        data: {
          status: 'ACCEPTED',
          accepted_by_customer_identity_id: params.customerIdentityId,
          accepted_at: now,
        },
        include: { quote_items: { orderBy: { created_at: 'asc' } } },
      });
      await reserveServiceFeeRefund(
        tx,
        params.claimId,
        quote.id,
        quote.total_amount,
      );
      return toQuoteRecord(updated);
    });
  }
}

export async function lockCurrentServiceQuote(
  tx: Prisma.TransactionClient,
  claimId: string,
) {
  await tx.$queryRaw`
    SELECT 1 FROM pg_advisory_xact_lock(
      hashtextextended('claim-payment:' || ${claimId}::uuid::text, 0)
    )
  `;
  return readCurrentServiceQuote(tx, claimId);
}

/** Same read as the locked variant, without taking the claim payment lock. */
export function readCurrentServiceQuote(
  tx: Prisma.TransactionClient,
  claimId: string,
) {
  return tx.quotes.findFirst({
    where: {
      claim_id: claimId,
      quote_type: 'SERVICE',
      status: { not: 'DRAFT' },
    },
    orderBy: [{ version_no: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
    include: { quote_items: { orderBy: { created_at: 'asc' } } },
  });
}

export function claimQuoteDecisionId(quote: {
  quote_items: readonly { metadata_json: Prisma.JsonValue | null }[];
}) {
  const values = quote.quote_items.map((item) => item.metadata_json);
  const metadata = values[0];
  return metadata &&
    typeof metadata === 'object' &&
    !Array.isArray(metadata) &&
    typeof metadata.decisionEventId === 'string'
    ? metadata.decisionEventId
    : undefined;
}

import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  DeliveryPickupFallbackReason,
  GetOrderDeliveryContextResponse,
  GetPickupOrderContextResponse,
  GetSoldRingEntitlementContextRequest,
  GetSoldRingEntitlementContextResponse,
  OrderDeliveryAddress,
  PickupOrderRingVersion,
} from '@app/contracts';
import { addHoChiMinhCalendarMonths } from '@app/common';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  HandoverStatusVersion,
  OrderHandoverRepository,
} from '../application/order-handover.repository';
import {
  MAINTENANCE_PLAN_COMPONENT,
  readFinalQuoteMaintenancePlan,
} from '../domain/final-quote-maintenance-plan';
import { isFinalPaymentSatisfied } from '../application/ordering-state';
import {
  ORDER_WITH_RELATIONS_INCLUDE,
  toFulfillmentModeChange,
  toOrderDetailRecord,
  toPaymentTransactionRecord,
} from './prisma-ordering.mappers';
import {
  enqueueSalesInvoice,
  getConfirmedSalesVersions,
} from './prisma-sales-documents.repository';

const HO_CHI_MINH_CITY_NAMES: ReadonlySet<string> = new Set([
  'hcm',
  'tphcm',
  'hochiminh',
  'tphochiminh',
  'thanhphohochiminh',
  'hochiminhcity',
]);

function snapshotDeliveryAddress(
  raw: Prisma.JsonValue,
): OrderDeliveryAddress | undefined {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
    return undefined;
  const { street, city, ward, district, wardCode } = raw;
  if (typeof street !== 'string' || !street.trim() || typeof city !== 'string')
    return undefined;
  const cityKey = city
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[\s.-]/gu, '');
  if (!HO_CHI_MINH_CITY_NAMES.has(cityKey)) return undefined;
  return {
    street: street.trim(),
    city: city.trim(),
    ward: typeof ward === 'string' ? ward.trim() || undefined : undefined,
    district:
      typeof district === 'string' ? district.trim() || undefined : undefined,
    wardCode:
      typeof wardCode === 'string' ? wardCode.trim() || undefined : undefined,
  };
}

@Injectable()
export class PrismaOrderHandoverRepository implements OrderHandoverRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getOrderNumbers(
    orderIds: readonly string[],
  ): Promise<{ orderId: string; orderNo: string }[]> {
    if (orderIds.length === 0) return [];
    const rows = await this.prisma.orders.findMany({
      where: { id: { in: [...orderIds] } },
      select: { id: true, order_no: true },
    });
    return rows.map((row) => ({ orderId: row.id, orderNo: row.order_no }));
  }

  getContext(orderId: string): Promise<GetPickupOrderContextResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      return this.readContext(tx, orderId);
    });
  }

  async switchDeliveryToPickup(
    orderId: string,
    reason: DeliveryPickupFallbackReason,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const context = await this.readContext(tx, orderId);
      if (
        context.fulfillmentMode === 'PICKUP' &&
        ['READY_FOR_HANDOVER', 'COMPLETED'].includes(context.status)
      )
        return context.status;
      if (
        context.fulfillmentMode !== 'DELIVERY' ||
        context.status !== 'READY_FOR_HANDOVER' ||
        !context.finalPaymentSatisfied ||
        !context.invoiceIssued ||
        context.pickupBlocked
      )
        throw new ConflictException('Order cannot switch to Store pickup');
      const now = new Date();
      // B1: remember the home delivery and why it ended. Written once; a replay returns above.
      const recorded = await tx.orders.findUnique({
        where: { id: orderId },
        select: { original_fulfillment_mode: true },
      });
      await tx.orders.update({
        where: { id: orderId },
        data: {
          fulfillment_mode: 'PICKUP',
          updated_at: now,
          ...(recorded?.original_fulfillment_mode == null && {
            original_fulfillment_mode: context.fulfillmentMode,
            fulfillment_mode_changed_at: now,
            fulfillment_mode_change_reason: reason,
          }),
        },
      });
      return context.status;
    });
  }

  getDeliveryContext(
    orderId: string,
  ): Promise<GetOrderDeliveryContextResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const context = await this.readContext(tx, orderId);
      if (
        context.status !== 'READY_FOR_HANDOVER' ||
        context.fulfillmentMode !== 'DELIVERY' ||
        context.pickupBlocked ||
        !context.finalConfirmationId ||
        !context.finalPaymentSatisfied ||
        !context.invoiceIssued
      ) {
        throw new ConflictException(
          'Order is not eligible for delivery assignment',
        );
      }
      return {
        orderId,
        finalConfirmationId: context.finalConfirmationId,
        ...(await this.readDeliveryDetails(tx, orderId)),
      };
    });
  }

  getSoldRingEntitlements({
    orderId,
    ringItemId,
  }: GetSoldRingEntitlementContextRequest): Promise<GetSoldRingEntitlementContextResponse> {
    return this.prisma.$transaction(async (tx) => {
      const id =
        orderId ??
        (
          await tx.ring_items.findUnique({
            where: { id: ringItemId },
            select: { order_id: true },
          })
        )?.order_id;
      if (!id) throw new NotFoundException('Order or ring not found');
      await this.lockOrder(tx, id);
      const order = await tx.orders.findUnique({
        where: { id },
        select: {
          id: true,
          owner_customer_identity_id: true,
          current_quote_id: true,
          status: true,
          fulfillment_mode: true,
          quotes_orders_current_quote_idToquotes: {
            select: { quote_type: true, status: true },
          },
          ring_items: {
            select: {
              id: true,
              current_version_id: true,
              warranty_started_at: true,
            },
          },
        },
      });
      if (
        !order ||
        (ringItemId && !order.ring_items.some((item) => item.id === ringItemId))
      ) {
        throw new NotFoundException('Order or ring not found');
      }
      const quote = order.quotes_orders_current_quote_idToquotes;
      if (
        order.status !== 'COMPLETED' ||
        !['PICKUP', 'DELIVERY'].includes(order.fulfillment_mode ?? '') ||
        !order.current_quote_id ||
        quote?.quote_type !== 'FINAL' ||
        quote.status !== 'ACCEPTED'
      ) {
        throw new ConflictException(
          'Completed handover and accepted Final Quote required',
        );
      }
      const confirmation = await getConfirmedSalesVersions(tx, order);
      const handedOverAt =
        order.ring_items[0]?.warranty_started_at?.toISOString();
      if (
        !confirmation ||
        !handedOverAt ||
        order.ring_items.some(
          (item) => item.warranty_started_at?.toISOString() !== handedOverAt,
        )
      ) {
        throw new ConflictException(
          'Verified handover and warranty start required',
        );
      }
      const rows = await tx.quote_items.findMany({
        where: {
          quote_id: order.current_quote_id,
          component_type: MAINTENANCE_PLAN_COMPONENT,
        },
        select: {
          id: true,
          ring_item_id: true,
          description: true,
          metadata_json: true,
        },
      });
      const ringIds = new Set(
        confirmation.items.map((item) => item.ringItemId),
      );
      const plans = rows.map((row) => {
        const policy = readFinalQuoteMaintenancePlan(row.metadata_json);
        if (!row.ring_item_id || !ringIds.delete(row.ring_item_id) || !policy) {
          throw new ConflictException(
            'Invalid purchased maintenance plan in Final Quote',
          );
        }
        return {
          ...policy,
          quoteItemId: row.id,
          ringItemId: row.ring_item_id,
          planName: row.description || policy.planCode,
        };
      });
      return {
        orderId: id,
        finalConfirmationId: confirmation.id,
        handedOverAt,
        items: confirmation.items,
        plans: ringItemId
          ? plans.filter((plan) => plan.ringItemId === ringItemId)
          : plans,
      };
    });
  }

  async readStatusVersion(orderId: string) {
    const [order] = await this.prisma.$queryRaw<HandoverStatusVersion[]>`
      SELECT updated_at::text AS "updatedAt", status FROM ordering.orders WHERE id = ${orderId}::uuid
    `;
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  beginRecovery(
    orderId: string,
    finalConfirmationId: string,
    version: HandoverStatusVersion,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.requireStatusVersion(tx, orderId, version);
      const order = await this.readContext(tx, orderId);
      if (
        order.finalConfirmationId !== finalConfirmationId ||
        order.pickupBlocked ||
        !['READY_FOR_HANDOVER', 'IN_PRODUCTION'].includes(order.status)
      )
        throw new ConflictException(
          'Order is not eligible to return to production',
        );
      return order.status === 'IN_PRODUCTION'
        ? order.status
        : this.setStatus(tx, orderId, 'IN_PRODUCTION');
    });
  }

  private async requireStatusVersion(
    tx: Prisma.TransactionClient,
    orderId: string,
    version: HandoverStatusVersion,
  ) {
    const [locked] = await tx.$queryRaw<HandoverStatusVersion[]>`
      SELECT updated_at::text AS "updatedAt", status FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE
    `;
    if (
      locked?.updatedAt !== version.updatedAt ||
      locked.status !== version.status
    )
      throw new ConflictException(
        'The order changed while checking handover proof',
      );
  }

  markReady(
    orderId: string,
    finalConfirmationId: string,
    items: readonly PickupOrderRingVersion[],
    version: HandoverStatusVersion,
  ): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      await this.requireStatusVersion(tx, orderId, version);
      const context = await this.readContext(tx, orderId);
      this.requireConfirmedItems(context, items);
      if (context.finalConfirmationId !== finalConfirmationId) {
        throw new ConflictException('Final Confirmation changed');
      }
      if (context.status === 'COMPLETED') return context.status;
      if (context.fulfillmentMode === 'DELIVERY')
        await this.readDeliveryDetails(tx, orderId);
      if (context.status === 'IN_PRODUCTION') {
        await this.setStatus(tx, orderId, 'READY_FOR_HANDOVER');
      } else if (context.status !== 'READY_FOR_HANDOVER') {
        throw new ConflictException('Order is not in production');
      }
      await enqueueSalesInvoice(tx, orderId);
      return 'READY_FOR_HANDOVER';
    });
  }

  complete(
    orderId: string,
    finalConfirmationId: string,
    items: readonly PickupOrderRingVersion[],
    completedAt: Date,
    fulfillmentMode: 'PICKUP' | 'DELIVERY',
  ): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const context = await this.readContext(tx, orderId);
      this.requireConfirmedItems(context, items);
      if (context.fulfillmentMode !== fulfillmentMode)
        throw new ConflictException(
          'Handover proof does not match the fulfillment mode',
        );
      if (context.finalConfirmationId !== finalConfirmationId) {
        throw new ConflictException('Final Confirmation changed');
      }
      if (
        context.status !== 'COMPLETED' &&
        (context.status !== 'READY_FOR_HANDOVER' ||
          !context.finalPaymentSatisfied ||
          !context.invoiceIssued)
      ) {
        throw new ConflictException(
          'Order is not eligible for handover completion',
        );
      }
      await tx.ring_items.updateMany({
        where: {
          order_id: orderId,
          id: { in: items.map(({ ringItemId }) => ringItemId) },
          warranty_started_at: null,
          warranty_expires_at: null,
          warranty_policy_version: null,
        },
        data: {
          warranty_started_at: completedAt,
          warranty_expires_at: addHoChiMinhCalendarMonths(completedAt, 12),
          warranty_policy_version: 'WARRANTY_12M_V1',
        },
      });
      if (context.status === 'COMPLETED') return context.status;
      return this.setStatus(tx, orderId, 'COMPLETED');
    });
  }

  private async lockOrder(
    tx: Prisma.TransactionClient,
    orderId: string,
  ): Promise<void> {
    await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
  }

  private async setStatus(
    tx: Prisma.TransactionClient,
    orderId: string,
    status: string,
  ): Promise<string> {
    await tx.$executeRaw`
      UPDATE ordering.orders SET status = ${status}, updated_at = now() WHERE id = ${orderId}::uuid
    `;
    return status;
  }

  private async readContext(
    tx: Prisma.TransactionClient,
    orderId: string,
  ): Promise<GetPickupOrderContextResponse> {
    const order = await tx.orders.findUnique({
      where: { id: orderId },
      include: ORDER_WITH_RELATIONS_INCLUDE,
    });
    if (!order) throw new NotFoundException('Order not found');
    const confirmation =
      order.quotes_orders_current_quote_idToquotes?.quote_type === 'FINAL' &&
      order.quotes_orders_current_quote_idToquotes.status === 'ACCEPTED'
        ? await getConfirmedSalesVersions(tx, order)
        : undefined;
    const payments = await tx.payment_transactions.findMany({
      where: { order_id: orderId },
    });
    const items = (confirmation?.items ?? []).map((item) => {
      const version = order.ring_items.find(
        (ring) => ring.id === item.ringItemId,
      )?.ring_item_versions_ring_items_current_version_idToring_item_versions;
      return {
        ...item,
        memoryEligible: Boolean(
          version?.id === item.ringItemVersionId &&
          version.memory_enabled &&
          ['FINGERPRINT', 'SOUNDWAVE'].includes(
            version.personalization_package,
          ),
        ),
      };
    });
    return {
      orderId,
      status: order.status,
      fulfillmentMode: order.fulfillment_mode ?? '',
      ownerIdentityId: order.owner_customer_identity_id,
      recipientName: order.recipient_name ?? undefined,
      recipientPhone: order.recipient_phone ?? undefined,
      deliveryAddress:
        order.fulfillment_mode === 'DELIVERY'
          ? snapshotDeliveryAddress(order.delivery_address_json)
          : undefined,
      recipientEmail: order.guest_email_verified_at
        ? (order.guest_email ?? undefined)
        : (order.recipient_email ?? undefined),
      orderNumber: order.order_no,
      invoiceNumber: order.invoice_no ?? undefined,
      fulfillmentModeChange: toFulfillmentModeChange(order),
      pickupBlocked: Boolean(
        await tx.order_cancellation_requests.findFirst({
          where: {
            order_id: orderId,
            status: { in: ['PROCESSING', 'REFUND_PENDING'] },
          },
          select: { id: true },
        }),
      ),
      finalConfirmationId: confirmation?.id,
      items:
        order.status === 'COMPLETED'
          ? await Promise.all(
              items.map(async (item) => ({
                ...item,
                saleCertificateNos: await this.readSoldCertificates(
                  tx,
                  item.ringItemId,
                  order.ring_items.find((ring) => ring.id === item.ringItemId)
                    ?.warranty_started_at ?? undefined,
                ),
              })),
            )
          : items,
      finalPaymentSatisfied: isFinalPaymentSatisfied(
        toOrderDetailRecord(order),
        payments.map(toPaymentTransactionRecord),
      ),
      invoiceIssued: Boolean(
        order.invoice_no && order.invoice_asset_key && order.invoice_issued_at,
      ),
      allNone: Boolean(
        order.ring_items.length &&
        order.ring_items.every(
          (item) =>
            item
              .ring_item_versions_ring_items_current_version_idToring_item_versions
              ?.personalization_package === 'NONE',
        ),
      ),
    };
  }

  private async readSoldCertificates(
    tx: Prisma.TransactionClient,
    ringItemId: string,
    handoverAt: Date | undefined,
  ) {
    const where: Prisma.allocationsWhereInput = {
      ring_item_id: ringItemId,
      certified_gemstone_id: { not: null },
      status: 'CONSUMED',
      ...(handoverAt && { created_at: { lte: handoverAt } }),
    };
    const newest = await tx.allocations.findFirst({
      where,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      select: { production_attempt_id: true },
    });
    if (!newest?.production_attempt_id) return [];
    const rows = await tx.allocations.findMany({
      where: { ...where, production_attempt_id: newest.production_attempt_id },
      select: { certified_gemstones: { select: { certificate_number: true } } },
    });
    return [
      ...new Set(
        rows.flatMap(
          (row) => row.certified_gemstones?.certificate_number ?? [],
        ),
      ),
    ];
  }

  private async readDeliveryDetails(
    tx: Prisma.TransactionClient,
    orderId: string,
  ) {
    const order = await tx.orders.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        recipient_name: true,
        recipient_phone: true,
        delivery_address_json: true,
        quotes_orders_current_quote_idToquotes: {
          select: { delivery_amount: true },
        },
      },
    });
    const address = snapshotDeliveryAddress(order.delivery_address_json);
    const recipientName = order.recipient_name?.trim();
    const recipientPhone = order.recipient_phone?.trim();
    if (
      !address ||
      !recipientName ||
      !recipientPhone ||
      !order.quotes_orders_current_quote_idToquotes?.delivery_amount.eq(0)
    ) {
      throw new ConflictException(
        'Delivery requires a confirmed recipient, Ho Chi Minh City address and zero delivery fee',
      );
    }
    return { address, recipientName, recipientPhone };
  }

  private requireConfirmedItems(
    context: GetPickupOrderContextResponse,
    evidence: readonly PickupOrderRingVersion[],
  ): void {
    const items = context.items ?? [];
    const versions = new Map(
      evidence.map(({ ringItemId, ringItemVersionId }) => [
        ringItemId,
        ringItemVersionId,
      ]),
    );
    if (
      (context.fulfillmentMode !== 'PICKUP' &&
        context.fulfillmentMode !== 'DELIVERY') ||
      context.pickupBlocked ||
      !context.finalConfirmationId ||
      items.length !== evidence.length ||
      items.length !== versions.size ||
      items.some(
        ({ ringItemId, ringItemVersionId }) =>
          versions.get(ringItemId) !== ringItemVersionId,
      )
    ) {
      throw new ConflictException(
        'Proof does not match the confirmed order for this action',
      );
    }
  }
}

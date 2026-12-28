import { Injectable } from '@nestjs/common';
import type {
  FulfillmentMethod,
  OrderPaymentStatus,
  OrderPaymentType,
  OrderStatus,
  PricedEngravingType,
  RingEngravingStatus,
  RingItemStatus,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { readStoredLines } from '../../../shared/ring-designs/price-lines-json';
import type { OrderReader } from '../application/order-reader.port';
import type {
  StoredComponent,
  StoredEngraving,
  StoredOrder,
  StoredPayment,
  StoredRing,
} from '../domain/stored-order';
import { readAddress, readSnapshot } from './stored-order-json';

const RING_PARTS = {
  ring_engravings: {
    include: {
      engraving_sources: { select: { name: true, deleted_at: true } },
    },
    orderBy: { zone_code: 'asc' },
  },
} satisfies Prisma.ring_itemsInclude;

const COMPONENT_PARTS = {
  ring_variants: {
    select: {
      sku: true,
      ring_templates: { select: { name: true } },
      materials: { select: { name: true } },
      ring_sizes: { select: { code: true } },
    },
  },
  gemstones: { select: { sku: true, name: true } },
  stock_allocations: {
    where: { status: { in: ['RESERVED', 'ISSUED'] } },
    include: { stock_lots: { select: { lot_code: true } } },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.ring_item_componentsInclude;

type RingRow = Prisma.ring_itemsGetPayload<{ include: typeof RING_PARTS }>;
type EngravingRow = RingRow['ring_engravings'][number];
type ComponentRow = Prisma.ring_item_componentsGetPayload<{
  include: typeof COMPONENT_PARTS;
}>;

/**
 * Payments and components have a partial unique index on their order or ring, which Prisma takes for
 * "at most one". They are read by themselves, never through the order.
 */
@Injectable()
export class PrismaOrderReader implements OrderReader {
  constructor(private readonly prisma: PrismaService) {}

  async find(
    orderId: string,
    customerId?: string,
  ): Promise<StoredOrder | undefined> {
    const row = await this.prisma.orders.findFirst({
      where: { id: orderId, customer_id: customerId },
      include: {
        users: {
          select: {
            id: true,
            full_name: true,
            account_type: true,
            email: true,
          },
        },
        ring_items: { include: RING_PARTS, orderBy: { item_no: 'asc' } },
      },
    });
    if (!row) return undefined;
    const [components, payments] = await Promise.all([
      this.prisma.ring_item_components.findMany({
        where: { ring_items: { order_id: orderId } },
        include: COMPONENT_PARTS,
        // The blank first: it has no position.
        orderBy: { position_code: { sort: 'asc', nulls: 'first' } },
      }),
      this.prisma.payments.findMany({
        where: { order_id: orderId },
        include: { payments: { select: { payment_type: true } } },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      }),
    ]);
    const { users } = row;
    return {
      id: row.id,
      orderCode: row.order_code,
      customer: {
        userId: users.id,
        fullName: users.full_name,
        accountType: users.account_type as 'REGISTERED' | 'GUEST',
        email: users.email ?? undefined,
      },
      status: row.status as OrderStatus,
      fulfillmentMethod: row.fulfillment_method as FulfillmentMethod,
      recipientName: row.recipient_name,
      recipientPhone: row.recipient_phone,
      address: readAddress(row.delivery_address),
      deliveryFeeVnd: row.delivery_fee_vnd,
      extraFeeVnd: row.extra_fee_vnd,
      cancelReason: row.cancel_reason ?? undefined,
      createdAt: row.created_at,
      completedAt: row.completed_at ?? undefined,
      updatedAt: row.updated_at,
      rings: row.ring_items.map((ring) => toRing(ring, components)),
      payments: payments.map((payment) => ({
        ...toStoredPayment(payment),
        refundOf: payment.payments?.payment_type as
          OrderPaymentType | undefined,
      })),
    };
  }

  async isDepositOpen(
    paymentId: string,
    requestCode: string,
  ): Promise<boolean> {
    const open = await this.prisma.payments.findFirst({
      where: {
        id: paymentId,
        status: 'PENDING',
        request_code: BigInt(requestCode),
      },
      select: { id: true },
    });
    return open !== null;
  }
}

function toStoredPayment(
  row: Prisma.paymentsGetPayload<object>,
): StoredPayment {
  return {
    id: row.id,
    type: row.payment_type as OrderPaymentType,
    amountVnd: row.amount_vnd,
    status: row.status as OrderPaymentStatus,
    requestCode: row.request_code?.toString(),
    transactionCode: row.transaction_code ?? undefined,
    expiresAt: row.expires_at ?? undefined,
    paidAt: row.paid_at ?? undefined,
    createdAt: row.created_at,
  };
}

function toRing(row: RingRow, components: readonly ComponentRow[]): StoredRing {
  return {
    id: row.id,
    itemNo: row.item_no,
    status: row.status as RingItemStatus,
    design: readSnapshot(row.design_snapshot),
    priceVnd: row.price_vnd,
    priceLines: readStoredLines(
      (row.price_snapshot as { lines?: unknown }).lines,
    ),
    quoteId: row.quote_id ?? undefined,
    serialNo: row.serial_no ?? undefined,
    components: components
      .filter(({ ring_item_id }) => ring_item_id === row.id)
      .map(toComponent),
    engravings: row.ring_engravings.map(toEngraving),
  };
}

function toComponent(row: ComponentRow): StoredComponent {
  const { ring_variants: blank, gemstones: gemstone } = row;
  const id = row.ring_variant_id ?? row.gemstone_id;
  const name = blank
    ? `${blank.ring_templates.name}, ${blank.materials.name}, size ${blank.ring_sizes.code}`
    : (gemstone?.name ?? '');
  return {
    id: row.id,
    componentType: row.component_type as StoredComponent['componentType'],
    item:
      id === null
        ? undefined
        : { id, sku: blank?.sku ?? gemstone?.sku ?? '', name },
    positionCode: row.position_code ?? undefined,
    quantity: row.quantity,
    allocations: row.stock_allocations.map((item) => ({
      lotId: item.stock_lot_id,
      lotCode: item.stock_lots.lot_code,
      quantity: item.quantity,
      status: item.status as 'RESERVED' | 'ISSUED',
    })),
  };
}

function toEngraving(row: EngravingRow): StoredEngraving {
  const { engraving_sources: source } = row;
  const config = (row.engraving_config ?? {}) as {
    font?: string;
    height_mm?: number;
    style?: string;
    segment_start_ms?: number;
  };
  return {
    id: row.id,
    engravingType: row.engraving_type as PricedEngravingType,
    zoneCode: row.zone_code,
    status: row.status as RingEngravingStatus,
    hasSource: row.engraving_source_id !== null,
    sourceName: source && !source.deleted_at ? source.name : undefined,
    text: row.text_content ?? undefined,
    font: config.font,
    heightMm: config.height_mm,
    style: config.style,
    segmentStartMs: config.segment_start_ms,
    artworkAssetId: row.artwork_asset_id ?? undefined,
    confirmedAt: row.confirmed_at ?? undefined,
  };
}

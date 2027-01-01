import { Injectable } from '@nestjs/common';
import type {
  FulfillmentMethod,
  OrderPaymentStatus,
  OrderPaymentType,
  OrderStatus,
  PricedEngravingType,
  RingEngravingStatus,
  RingItemStatus,
  RingMemoryOfOrder,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  toDeliveryRequest,
  WITH_DELIVERY,
} from '../../../shared/deliveries/delivery-request-view';
import { daysCancelledByStore } from '../../../shared/deliveries/store-cancellations';
import {
  wantedMemories,
  type WantedMemory,
} from '../../../shared/experience-grpc/wanted-memories';
import {
  readFeesBack,
  readPaidFees,
} from '../../../shared/refunds/repair-fees';
import { readStoredLines } from '../../../shared/ring-designs/price-lines-json';
import { promisedDay } from '../../../shared/ring-production/promised-day';
import {
  readReworkNotes,
  type ReworkNote,
} from '../../../shared/ring-production/rework-notes';
import { PART_NAMES, partName } from '../../../shared/stock-levels/part-name';
import type { OrderReader } from '../application/order-reader.port';
import { isAnswered } from '../domain/shortage';
import type {
  StoredComponent,
  StoredEngraving,
  StoredOrder,
  StoredPayment,
  RingLook,
  StoredRing,
} from '../domain/stored-order';
import { claimOfFee, extraOfFee } from './claim-fees';
import { findSubstitutes, PART_OF_RING } from './find-substitutes';
import { readRingLooks } from './ring-looks';
import { toStoredShortage } from './shortage-row';
import { deliveriesOf } from './stored-deliveries';
import { readAddress, readSnapshot } from './stored-order-json';
import { depositKeepableFrom } from './unclaimed-order';

const RING_PARTS = {
  quotes: { select: { expected_completion_date: true } },
  ring_engravings: {
    include: {
      engraving_sources: { select: { name: true, deleted_at: true } },
    },
    orderBy: { zone_code: 'asc' },
  },
} satisfies Prisma.ring_itemsInclude;

const COMPONENT_PARTS = {
  ...PART_NAMES,
  ring_variants: {
    select: {
      ...PART_NAMES.ring_variants.select,
      template_id: true,
      material_id: true,
    },
  },
  stock_allocations: {
    where: { status: { in: ['RESERVED', 'ISSUED'] } },
    include: { stock_lots: { select: { lot_code: true } } },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.ring_item_componentsInclude;

const WITH_PART = {
  ring_item_components: { include: PART_OF_RING },
} satisfies Prisma.material_shortagesInclude;

type RingRow = Prisma.ring_itemsGetPayload<{ include: typeof RING_PARTS }>;
type EngravingRow = RingRow['ring_engravings'][number];
type ComponentRow = Prisma.ring_item_componentsGetPayload<{
  include: typeof COMPONENT_PARTS;
}>;

type PaymentRow = Prisma.paymentsGetPayload<object>;
type ClaimRow = Prisma.claimsGetPayload<object>;

/**
 * Payments, components, shortages, work orders, deliveries and what was asked about them have a partial
 * unique index on what they belong to, which Prisma takes for "at most one". They are read by themselves,
 * never through the order.
 */
@Injectable()
export class PrismaOrderReader implements OrderReader {
  constructor(private readonly prisma: PrismaService) {}

  reworkNotes(orderId: string): Promise<ReworkNote[]> {
    return readReworkNotes(this.prisma, [orderId]);
  }

  depositKeepableFrom(orderId: string): Promise<Date | undefined> {
    return depositKeepableFrom(this.prisma, orderId);
  }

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
    const [
      components,
      payments,
      shortages,
      works,
      deliveries,
      cancelledDays,
      deliveryRequest,
      receivedBy,
      claims,
      memories,
    ] = await Promise.all([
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
      this.prisma.material_shortages.findMany({
        where: {
          closed_at: null,
          ring_item_components: { ring_items: { order_id: orderId } },
        },
        include: WITH_PART,
        // Those of one moment as the rings show them.
        orderBy: [
          { created_at: 'asc' },
          { ring_item_components: { ring_items: { item_no: 'asc' } } },
          { ring_item_components: { component_type: 'desc' } },
          { ring_item_components: { position_code: 'asc' } },
        ],
      }),
      this.prisma.work_orders.findMany({
        where: {
          work_type: 'PRODUCTION',
          status: { not: 'CANCELLED' },
          ring_items: { order_id: orderId },
        },
        select: { ring_item_id: true, due_date: true },
      }),
      deliveriesOf(this.prisma, orderId),
      daysCancelledByStore(this.prisma, [orderId]),
      this.prisma.delivery_requests.findFirst({
        where: { order_id: orderId, status: { not: 'CANCELLED' } },
        include: WITH_DELIVERY,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      }),
      row.status === 'COMPLETED'
        ? readReceiver(this.prisma, orderId)
        : undefined,
      row.status === 'COMPLETED'
        ? this.prisma.claims.findMany({
            where: { ring_items: { order_id: orderId } },
          })
        : [],
      wantedMemories(
        this.prisma,
        Prisma.sql`o.id = ${orderId}::uuid`,
        row.ring_items.length,
      ),
    ]);
    const claimIds = claims.map(({ id }: ClaimRow) => id);
    const [looks, paidFees, feesBack] = await Promise.all([
      readRingLooks(this.prisma, row.ring_items, components),
      readPaidFees(this.prisma, claimIds),
      claimIds.length > 0
        ? readFeesBack(this.prisma, orderId)
        : new Map<string, bigint>(),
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
      recipientPhone: row.recipient_phone ?? undefined,
      address: readAddress(row.delivery_address),
      deliveryFeeVnd: row.delivery_fee_vnd,
      extraFeeVnd: row.extra_fee_vnd,
      cancelReason: row.cancel_reason ?? undefined,
      createdAt: row.created_at,
      completedAt: row.completed_at ?? undefined,
      updatedAt: row.updated_at,
      rings: row.ring_items.map((ring) =>
        toRing(
          ring,
          components,
          looks.get(ring.id),
          works.find(({ ring_item_id }) => ring_item_id === ring.id)?.due_date,
          memories.find(({ ringItemId }) => ringItemId === ring.id),
        ),
      ),
      payments: payments
        .map((payment) => ({
          ...toStoredPayment(payment),
          refundOf: payment.payments?.payment_type as
            OrderPaymentType | undefined,
          isForReturn: claims.some(
            ({ resolution, payment_id }) =>
              resolution === 'REFUND' && payment_id === payment.id,
          ),
          feeBackVnd: feesBack.get(payment.id),
          fee: feeOf(payment, payments, claims, paidFees),
        }))
        .filter(
          ({ fee }) => !fee || !customerId || fee.requesterId === customerId,
        ),
      // The shop makes a ring again for a claim: its buyer has nothing to do with the parts.
      shortages:
        customerId && row.status === 'COMPLETED'
          ? []
          : await withSubstitutes(this.prisma, shortages),
      deliveries,
      dayCancelledByStore: cancelledDays.get(orderId),
      deliveryRequest: deliveryRequest
        ? toDeliveryRequest(deliveryRequest, row.delivery_fee_vnd)
        : undefined,
      receivedBy,
    };
  }
}

/** The customer is only offered another stone when there is one. Nobody asks before the Manager answered. */
function withSubstitutes(
  prisma: PrismaService,
  rows: readonly Prisma.material_shortagesGetPayload<{
    include: typeof WITH_PART;
  }>[],
): Promise<StoredOrder['shortages']> {
  return Promise.all(
    rows.map(async (row) => {
      const shortage = toStoredShortage(row);
      const found = isAnswered(shortage)
        ? await findSubstitutes(prisma, row.ring_item_components, new Date())
        : [];
      return { ...shortage, hasSubstitute: found.length > 0 };
    }),
  );
}

/** An order has no column for it: `completeOrder` writes it into the audit log. */
async function readReceiver(
  prisma: PrismaService,
  orderId: string,
): Promise<string | undefined> {
  const row = await prisma.audit_events.findFirst({
    where: {
      entity_type: 'orders',
      entity_id: orderId,
      action: 'ORDER_COMPLETED',
    },
    select: { changes: true },
  });
  const changes = row?.changes as { received_by?: [null, string] } | undefined;
  return changes?.received_by?.[1];
}

function feeOf(
  payment: PaymentRow,
  known: readonly PaymentRow[],
  claims: readonly ClaimRow[],
  paidFees: ReadonlyMap<string, bigint>,
): StoredPayment['fee'] {
  const source = known.find(({ id }) => id === payment.source_payment_id);
  const fee = source ?? payment;
  if (fee.payment_type !== 'SERVICE_FEE') return undefined;
  const claim = claimOfFee(claims, fee);
  return {
    requesterId: claim?.requester_user_id,
    extraVnd: extraOfFee(payment, claim, known, paidFees),
  };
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

function toRing(
  row: RingRow,
  components: readonly ComponentRow[],
  look: RingLook | undefined,
  dueDate: Date | null | undefined,
  memory: WantedMemory | undefined,
): StoredRing {
  return {
    id: row.id,
    itemNo: row.item_no,
    status: row.status as RingItemStatus,
    design: readSnapshot(row.design_snapshot),
    look,
    priceVnd: row.price_vnd,
    priceLines: readStoredLines(
      (row.price_snapshot as { lines?: unknown }).lines,
    ),
    quoteId: row.quote_id ?? undefined,
    serialNo: row.serial_no ?? undefined,
    warrantyExpiresAt: row.warranty_expires_at ?? undefined,
    promisedDay: promisedDay({
      quotedDate: dayOf(row.quotes?.expected_completion_date),
      dueDate: dayOf(dueDate),
    }),
    dueDay: dayOf(dueDate),
    memoryState: memoryStateOf(memory),
    components: components
      .filter(({ ring_item_id }) => ring_item_id === row.id)
      .map(toComponent),
    engravings: row.ring_engravings.map(toEngraving),
  };
}

/** Absent before the deposit and for a ring that cannot have one. */
function memoryStateOf(
  memory: WantedMemory | undefined,
): RingMemoryOfOrder | undefined {
  if (!memory?.canHaveMemory || memory.status === 'DISABLED') return undefined;
  return memory.hasMemory ? 'ON' : 'AVAILABLE';
}

function dayOf(date: Date | null | undefined): string | undefined {
  return date?.toISOString().slice(0, 10);
}

function toComponent(row: ComponentRow): StoredComponent {
  const id = row.ring_variant_id ?? row.gemstone_id;
  return {
    id: row.id,
    componentType: row.component_type as StoredComponent['componentType'],
    item: id === null ? undefined : { id, ...partName(row) },
    positionCode: row.position_code ?? undefined,
    quantity: row.quantity,
    allocations: row.stock_allocations.map((item) => ({
      allocationId: item.id,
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

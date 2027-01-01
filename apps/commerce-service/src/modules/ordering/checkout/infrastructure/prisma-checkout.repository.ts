import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ORDER_REASONS, type DesignStatus } from '@app/contracts';
import {
  Prisma,
  type ring_designs,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { CartLine } from '../../../shared/cart-rings/cart-line';
import { toPresetRow } from '../../../shared/cart-rings/preset-row';
import {
  findQuotedLine,
  listCartLines,
  toPresetLine,
} from '../../../shared/cart-rings/stored-cart-lines';
import type { BoughtNow } from '../../../shared/orders/design-snapshot';
import { sourceIdsOf } from '../../../shared/ring-designs/design-config';
import { lockDesigns } from '../../../shared/ring-designs/lock-design';
import {
  becomeQuotedRing,
  releaseAcceptedQuote,
} from '../../../shared/ring-designs/quote-rows';
import { readQuotedRing } from '../../../shared/ring-designs/quoted-ring';
import { newOrderCode, newRequestCode } from '../../shared/domain/order-codes';
import { toJson } from '../../shared/infrastructure/stored-order-json';
import { recordTerms } from '../../shared/infrastructure/unclaimed-order';
import type {
  CheckoutRepository,
  PlacedDeposit,
} from '../application/checkout.repository';
import type { NewOrder, OrderedLine } from '../domain/new-order';
import { ringRows, type RingFacts } from './order-rows';

type Transaction = Prisma.TransactionClient;

const CODE_ATTEMPTS = 5;

@Injectable()
export class PrismaCheckoutRepository implements CheckoutRepository {
  constructor(private readonly prisma: PrismaService) {}

  cart(customerId: string): Promise<CartLine[]> {
    return listCartLines(this.prisma, customerId);
  }

  async findDesign(customerId: string, designId: string) {
    const row = await this.prisma.ring_designs.findFirst({
      where: { id: designId, customer_id: customerId },
    });
    if (!row) return undefined;
    return { status: row.status as DesignStatus, line: toPresetLine(row) };
  }

  findQuoted(customerId: string, quoteId: string) {
    return findQuotedLine(this.prisma, customerId, quoteId);
  }

  async place(order: NewOrder): Promise<PlacedDeposit | string> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.placeAs(newOrderCode(), order);
      } catch (error: unknown) {
        // Every other key is a new id: only the two codes can clash.
        const isTaken =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002';
        if (!isTaken || attempt === CODE_ATTEMPTS) throw error;
      }
    }
  }

  private placeAs(
    orderCode: string,
    order: NewOrder,
  ): Promise<PlacedDeposit | string> {
    return this.prisma.$transaction(async (tx) => {
      const { customerId, lines, placedAt } = order;
      const ordered = await takeDesigns(tx, order);
      if (!ordered) return ORDER_REASONS.ITEMS_CHANGED;
      const { designs, boughtNow } = ordered;

      const orderId = randomUUID();
      await tx.orders.create({
        data: {
          id: orderId,
          order_code: orderCode,
          customer_id: customerId,
          status: 'PENDING_DEPOSIT',
          fulfillment_method: order.method,
          recipient_name: order.recipient.name,
          recipient_phone: order.recipient.phone ?? null,
          delivery_address: order.address && toJson(order.address),
          delivery_fee_vnd: order.deliveryFeeVnd,
          created_at: placedAt,
          updated_at: placedAt,
        },
      });
      const rows = ringRows(
        orderId,
        lines,
        await readFacts(tx, lines, designs),
        boughtNow,
        placedAt,
      );
      await tx.ring_items.createMany({ data: rows.rings });
      await tx.ring_item_components.createMany({ data: rows.components });
      await tx.ring_engravings.createMany({ data: rows.engravings });
      await recordTerms(tx, {
        orderId,
        customerId,
        unclaimedDays: order.unclaimedDays,
      });
      const requestCode = newRequestCode(placedAt);
      const { id: paymentId } = await tx.payments.create({
        data: {
          order_id: orderId,
          payment_type: 'DEPOSIT',
          amount_vnd: order.depositVnd,
          status: 'PENDING',
          request_code: BigInt(requestCode),
          expires_at: order.depositExpiresAt,
          created_at: placedAt,
        },
        select: { id: true },
      });
      await tx.ring_designs.updateMany({
        where: { id: { in: designs.map(({ id }) => id) } },
        data: { status: 'ORDERED', updated_at: placedAt },
      });
      return {
        type: 'DEPOSIT',
        orderId,
        paymentId,
        orderCode,
        requestCode,
        amountVnd: order.depositVnd,
        expiresAt: order.depositExpiresAt,
      };
    });
  }
}

interface TakenDesigns {
  readonly designs: readonly ring_designs[];
  /** Absent: they were in the cart, and go back there when the order is not paid. */
  readonly boughtNow?: BoughtNow;
}

/** Undefined, with nothing written, when one of them is not what was checked. */
async function takeDesigns(
  tx: Transaction,
  { customerId, lines, buyNow, placedAt }: NewOrder,
): Promise<TakenDesigns | undefined> {
  if (buyNow?.kind === 'RING') {
    const data = toPresetRow(customerId, buyNow.line, 'ORDERED');
    return {
      designs: [await tx.ring_designs.create({ data })],
      boughtNow: 'RING',
    };
  }
  const designs = await lockDesigns(
    tx,
    customerId,
    lines.map(({ designId }) => designId),
  );
  const isAsChecked = lines.every(({ designId, readAt }) => {
    const design = designs.find(({ id }) => id === designId);
    const isFree =
      design?.status === 'IN_CART' || (buyNow && design?.status === 'DRAFT');
    return isFree && design?.updated_at.getTime() === readAt.getTime();
  });
  if (
    !isAsChecked ||
    !(await areQuotesValid(tx, lines, buyNow !== undefined, placedAt)) ||
    !(await holdSources(tx, customerId, lines))
  ) {
    return undefined;
  }
  const boughtNow = designs.some(({ status }) => status === 'DRAFT')
    ? 'DESIGN'
    : undefined;
  if (buyNow?.kind !== 'QUOTE') return { designs, boughtNow };
  return {
    designs: [await acceptQuote(tx, designs[0], buyNow.quoteId, placedAt)],
    boughtNow,
  };
}

/**
 * The other quotes of the design stay open until the deposit is paid: without it the customer can still
 * choose one of them.
 */
async function acceptQuote(
  tx: Transaction,
  design: ring_designs,
  quoteId: string,
  now: Date,
): Promise<ring_designs> {
  const { quote_requests: request } = await tx.quotes.findUniqueOrThrow({
    where: { id: quoteId },
    select: { quote_requests: { select: { design_snapshot: true } } },
  });
  // It may be in the cart with another one.
  await releaseAcceptedQuote(tx, design.id, now);
  await tx.quotes.update({
    where: { id: quoteId },
    data: { status: 'ACCEPTED', responded_at: now },
  });
  const ring = readQuotedRing(request.design_snapshot);
  return becomeQuotedRing(tx, design, ring, 'ORDERED', now);
}

/** A quote changes only while its design is locked, so what is read here stays true. */
async function areQuotesValid(
  tx: Transaction,
  lines: readonly OrderedLine[],
  mayBeOpen: boolean,
  now: Date,
): Promise<boolean> {
  const quoteIds = lines.flatMap(({ quoteId }) => quoteId ?? []);
  if (quoteIds.length === 0) return true;
  const valid = await tx.quotes.count({
    where: {
      id: { in: quoteIds },
      status: { in: mayBeOpen ? ['SENT', 'ACCEPTED'] : ['ACCEPTED'] },
      valid_until: { gte: now },
    },
  });
  return valid === quoteIds.length;
}

/** The recordings and fingerprints exist, and nobody deletes them before the order is saved. */
async function holdSources(
  tx: Transaction,
  customerId: string,
  lines: readonly OrderedLine[],
): Promise<boolean> {
  const sourceIds = [
    ...new Set(
      lines.flatMap(({ engravings }) =>
        sourceIdsOf(engravings.map(({ engraving }) => engraving)),
      ),
    ),
  ];
  if (sourceIds.length === 0) return true;
  const held = await tx.$queryRaw<unknown[]>`
    SELECT id FROM personalization.engraving_sources
    WHERE id = ANY(${sourceIds}::uuid[]) AND customer_id = ${customerId}::uuid
      AND deleted_at IS NULL
    ORDER BY id
    FOR SHARE`;
  return held.length === sourceIds.length;
}

/** The weight and the model that go into the snapshot, by design id. */
async function readFacts(
  tx: Transaction,
  lines: readonly OrderedLine[],
  designs: readonly ring_designs[],
): Promise<ReadonlyMap<string, RingFacts>> {
  const designOf = new Map(designs.map((design) => [design.id, design]));
  const variantIds = lines.flatMap(({ designId, blankVariantId }) => [
    blankVariantId ?? [],
    designOf.get(designId)?.ring_variant_id ?? [],
  ]);
  const variants = await tx.ring_variants.findMany({
    where: { id: { in: variantIds.flat() } },
    select: {
      id: true,
      standard_weight_g: true,
      glb_asset_override_id: true,
      ring_templates: { select: { glb_asset_id: true } },
    },
  });
  const quotes = await tx.quotes.findMany({
    where: { id: { in: lines.flatMap(({ quoteId }) => quoteId ?? []) } },
    select: {
      id: true,
      quote_requests: { select: { technical_spec: true } },
    },
  });
  return new Map(
    lines.map(({ designId, blankVariantId, quoteId }) => {
      const design = designOf.get(designId);
      const blank = variants.find(({ id }) => id === blankVariantId);
      const start = variants.find(({ id }) => id === design?.ring_variant_id);
      const spec = quotes.find(({ id }) => id === quoteId)?.quote_requests
        .technical_spec as { weight_g?: number } | null | undefined;
      return [
        designId,
        {
          weightG: blank ? Number(blank.standard_weight_g) : spec?.weight_g,
          glbAssetId:
            design?.glb_asset_id ??
            start?.glb_asset_override_id ??
            start?.ring_templates.glb_asset_id ??
            undefined,
        },
      ];
    }),
  );
}

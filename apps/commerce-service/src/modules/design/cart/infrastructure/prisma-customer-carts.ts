import { Injectable } from '@nestjs/common';
import {
  CART_LIMITS,
  type DesignStatus,
  type QuoteStatus,
} from '@app/contracts';
import type {
  Prisma,
  ring_designs,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { V3Client } from '../../../shared/v3-client';
import {
  readStoredConfig,
  toStoredConfig,
} from '../../shared/infrastructure/design-config-json';
import { lockDesign } from '../../shared/infrastructure/lock-design';
import { readStoredLines } from '../../shared/infrastructure/price-lines-json';
import { releaseAcceptedQuote } from '../../shared/infrastructure/quote-rows';
import type { CustomerCarts, SavedDesign } from '../application/cart.store';
import {
  staysAsDesign,
  takesMoreOf,
  type CartLine,
  type CustomLine,
  type LineQuote,
  type PresetLine,
} from '../domain/cart-line';

const PRESET_IN_CART = { design_type: 'PRESET', status: 'IN_CART' } as const;

@Injectable()
export class PrismaCustomerCarts implements CustomerCarts {
  constructor(private readonly prisma: PrismaService) {}

  list(customerId: string): Promise<CartLine[]> {
    return listLines(this.prisma, customerId);
  }

  async insert(customerId: string, line: PresetLine): Promise<void> {
    await this.prisma.ring_designs.create({ data: toRow(customerId, line) });
  }

  async replace(
    customerId: string,
    line: CartLine,
    readAt: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.ring_designs.updateMany({
      where: {
        id: line.id,
        customer_id: customerId,
        design_type: line.designType ?? 'PRESET',
        status: 'IN_CART',
        updated_at: sameMillisecond(readAt),
      },
      data: {
        // The price of a Custom ring is for the ring as it is, so only how many can change here.
        ...(line.designType !== 'CUSTOM' && {
          ring_variant_id: line.ringVariantId,
          design_config: toConfig(line),
        }),
        quantity: line.quantity,
        updated_at: line.updatedAt,
      },
    });
    return count > 0;
  }

  remove(customerId: string, lineId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const row = await lockDesign(tx, customerId, lineId);
      if (row?.status !== 'IN_CART') return false;
      const line = toPresetLine(row);
      const where = { id: lineId };
      if (line && !staysAsDesign(line)) {
        await tx.ring_designs.delete({ where });
        return true;
      }
      const now = new Date();
      if (!line) await releaseAcceptedQuote(tx, row.id, now);
      const data = { status: 'DRAFT', updated_at: now };
      await tx.ring_designs.update({ where, data });
      return true;
    });
  }

  async findDesign(
    customerId: string,
    designId: string,
  ): Promise<SavedDesign | undefined> {
    const row = await this.prisma.ring_designs.findFirst({
      where: { id: designId, customer_id: customerId },
    });
    if (!row) return undefined;
    return { status: row.status as DesignStatus, line: toPresetLine(row) };
  }

  async takeIn(
    customerId: string,
    line: PresetLine,
    readAt: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.ring_designs.updateMany({
      where: {
        id: line.id,
        customer_id: customerId,
        design_type: 'PRESET',
        status: 'DRAFT',
        updated_at: sameMillisecond(readAt),
      },
      data: {
        status: 'IN_CART',
        quantity: line.quantity,
        updated_at: line.updatedAt,
      },
    });
    return count > 0;
  }

  async addAll(
    customerId: string,
    lines: readonly PresetLine[],
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Already here when an earlier claim was saved but its answer was lost.
      const moved = await tx.ring_designs.findMany({
        where: { id: { in: lines.map(({ id }) => id) } },
        select: { id: true },
      });
      const cart = await listLines(tx, customerId);
      const updatedAt = new Date();
      for (const line of lines) {
        if (moved.some(({ id }) => id === line.id)) continue;
        const index = cart.findIndex((item) => takesMoreOf(item, line));
        if (index < 0) {
          const added = { ...line, updatedAt };
          await tx.ring_designs.create({ data: toRow(customerId, added) });
          cart.push(added);
          continue;
        }
        const quantity = Math.min(
          cart[index].quantity + line.quantity,
          CART_LIMITS.QUANTITY,
        );
        await tx.ring_designs.updateMany({
          where: {
            ...PRESET_IN_CART,
            id: cart[index].id,
            customer_id: customerId,
          },
          data: { quantity, updated_at: updatedAt },
        });
        cart[index] = { ...cart[index], quantity };
      }
    });
  }
}

async function listLines(
  client: V3Client,
  customerId: string,
): Promise<CartLine[]> {
  const rows = await client.ring_designs.findMany({
    where: { status: 'IN_CART', customer_id: customerId },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  });
  const quotes = await acceptedQuotes(
    client,
    rows.flatMap((row) => (row.design_type === 'CUSTOM' ? [row.id] : [])),
  );
  return rows.map(
    (row) => toPresetLine(row) ?? toCustomLine(row, quotes.get(row.id)),
  );
}

/** The quote each of these designs is in the cart with, by design id. It may have expired since. */
async function acceptedQuotes(
  client: V3Client,
  designIds: string[],
): Promise<Map<string, LineQuote>> {
  if (designIds.length === 0) return new Map();
  const rows = await client.quotes.findMany({
    where: {
      quote_requests: { ring_design_id: { in: designIds } },
      status: { in: ['ACCEPTED', 'EXPIRED'] },
      responded_at: { not: null },
    },
    include: {
      quote_requests: {
        select: { ring_design_id: true, approved_variant_id: true },
      },
    },
    // The last one wins below.
    orderBy: { responded_at: 'asc' },
  });
  return new Map(
    rows.map((row) => [
      row.quote_requests.ring_design_id,
      {
        id: row.id,
        code: row.quote_code,
        status: row.status as QuoteStatus,
        validUntil: row.valid_until,
        priceVnd: row.price_vnd,
        lines: readStoredLines(
          (row.price_snapshot as { lines?: unknown }).lines,
        ),
        approvedVariantId: row.quote_requests.approved_variant_id ?? undefined,
      },
    ]),
  );
}

/** Undefined for a Custom ring. The table requires a blank for PRESET. */
function toPresetLine(row: ring_designs): PresetLine | undefined {
  if (row.design_type !== 'PRESET' || row.ring_variant_id === null) {
    return undefined;
  }
  const { stones, engravings, memoryEnabled } = readStoredConfig(
    row.design_config,
  );
  return {
    id: row.id,
    name: row.name ?? undefined,
    ringVariantId: row.ring_variant_id,
    stones,
    engravings,
    memoryEnabled,
    quantity: row.quantity,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toCustomLine(
  row: ring_designs,
  quote: LineQuote | undefined,
): CustomLine {
  const { materialId, ringSizeId, stones, engravings, memoryEnabled } =
    readStoredConfig(row.design_config);
  return {
    designType: 'CUSTOM',
    id: row.id,
    name: row.name ?? undefined,
    ringVariantId: row.ring_variant_id ?? undefined,
    materialId,
    ringSizeId,
    stones,
    engravings,
    memoryEnabled,
    quote,
    quantity: row.quantity,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toConfig(line: PresetLine): Prisma.InputJsonObject {
  return toStoredConfig({
    changes: {},
    stones: line.stones.map((stone) => ({ ...stone, placements: [] })),
    engravings: line.engravings ?? [],
    memoryEnabled: line.memoryEnabled ?? false,
  });
}

function toRow(
  customerId: string,
  line: PresetLine,
): Prisma.ring_designsUncheckedCreateInput {
  return {
    ...PRESET_IN_CART,
    id: line.id,
    customer_id: customerId,
    ring_variant_id: line.ringVariantId,
    design_config: toConfig(line),
    quantity: line.quantity,
    created_at: line.createdAt,
    updated_at: line.updatedAt,
  };
}

/** PostgreSQL keeps microseconds, a `Date` does not. */
function sameMillisecond(date: Date): Prisma.DateTimeFilter {
  return { gte: date, lt: new Date(date.getTime() + 1) };
}

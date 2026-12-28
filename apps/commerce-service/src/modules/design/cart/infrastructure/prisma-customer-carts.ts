import { Injectable } from '@nestjs/common';
import { CART_LIMITS, type DesignStatus } from '@app/contracts';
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
import type { CustomerCarts, SavedDesign } from '../application/cart.store';
import { staysAsDesign, takesMoreOf, type CartLine } from '../domain/cart-line';

/** Custom rings enter the cart with their accepted quote, in a later step. */
const IN_CART = { design_type: 'PRESET', status: 'IN_CART' } as const;

@Injectable()
export class PrismaCustomerCarts implements CustomerCarts {
  constructor(private readonly prisma: PrismaService) {}

  list(customerId: string): Promise<CartLine[]> {
    return listLines(this.prisma, customerId);
  }

  async insert(customerId: string, line: CartLine): Promise<void> {
    await this.prisma.ring_designs.create({ data: toRow(customerId, line) });
  }

  async replace(
    customerId: string,
    line: CartLine,
    readAt: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.ring_designs.updateMany({
      where: {
        ...IN_CART,
        id: line.id,
        customer_id: customerId,
        updated_at: sameMillisecond(readAt),
      },
      data: {
        ring_variant_id: line.ringVariantId,
        design_config: toConfig(line),
        quantity: line.quantity,
        updated_at: line.updatedAt,
      },
    });
    return count > 0;
  }

  remove(customerId: string, lineId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const row = await lockDesign(tx, customerId, lineId);
      const line = row?.status === 'IN_CART' ? toLine(row) : undefined;
      if (!line) return false;
      const where = { id: lineId };
      if (staysAsDesign(line)) {
        const data = { status: 'DRAFT', updated_at: new Date() };
        await tx.ring_designs.update({ where, data });
      } else {
        await tx.ring_designs.delete({ where });
      }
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
    return { status: row.status as DesignStatus, line: toLine(row) };
  }

  async takeIn(
    customerId: string,
    line: CartLine,
    readAt: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.ring_designs.updateMany({
      where: {
        id: line.id,
        customer_id: customerId,
        design_type: IN_CART.design_type,
        status: 'DRAFT',
        updated_at: sameMillisecond(readAt),
      },
      data: {
        status: IN_CART.status,
        quantity: line.quantity,
        updated_at: line.updatedAt,
      },
    });
    return count > 0;
  }

  async addAll(customerId: string, lines: readonly CartLine[]): Promise<void> {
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
          where: { ...IN_CART, id: cart[index].id, customer_id: customerId },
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
    where: { ...IN_CART, customer_id: customerId },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  });
  return rows.flatMap((row) => toLine(row) ?? []);
}

/** Undefined for a Custom ring. The table requires a blank for PRESET. */
function toLine(row: ring_designs): CartLine | undefined {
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

function toConfig(line: CartLine): Prisma.InputJsonObject {
  return toStoredConfig({
    changes: {},
    stones: line.stones.map((stone) => ({ ...stone, placements: [] })),
    engravings: line.engravings ?? [],
    memoryEnabled: line.memoryEnabled ?? false,
  });
}

function toRow(
  customerId: string,
  line: CartLine,
): Prisma.ring_designsUncheckedCreateInput {
  return {
    ...IN_CART,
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

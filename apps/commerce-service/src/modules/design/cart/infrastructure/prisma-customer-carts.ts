import { Injectable } from '@nestjs/common';
import { CART_LIMITS } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { V3Client } from '../../../shared/v3-client';
import type { CustomerCarts } from '../application/cart.store';
import { isSameRing, type CartLine } from '../domain/cart-line';
import { readStones, toDesignConfig } from './design-config';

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
        design_config: toDesignConfig(line),
        quantity: line.quantity,
        updated_at: line.updatedAt,
      },
    });
    return count > 0;
  }

  async remove(customerId: string, lineId: string): Promise<boolean> {
    const { count } = await this.prisma.ring_designs.deleteMany({
      where: { ...IN_CART, id: lineId, customer_id: customerId },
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
        const index = cart.findIndex((item) => isSameRing(item, line));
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
  return rows.flatMap((row) =>
    // The table requires a blank for PRESET.
    row.ring_variant_id === null
      ? []
      : {
          id: row.id,
          ringVariantId: row.ring_variant_id,
          stones: readStones(row.design_config),
          quantity: row.quantity,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        },
  );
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
    design_config: toDesignConfig(line),
    quantity: line.quantity,
    created_at: line.createdAt,
    updated_at: line.updatedAt,
  };
}

/** PostgreSQL keeps microseconds, a `Date` does not. */
function sameMillisecond(date: Date): Prisma.DateTimeFilter {
  return { gte: date, lt: new Date(date.getTime() + 1) };
}

import { Injectable } from '@nestjs/common';
import { CART_LIMITS, type DesignStatus } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { toStoredConfig } from '../../../shared/ring-designs/design-config-json';
import { lockDesign } from '../../../shared/ring-designs/lock-design';
import { releaseAcceptedQuote } from '../../shared/infrastructure/quote-rows';
import type { CustomerCarts, SavedDesign } from '../application/cart.store';
import {
  staysAsDesign,
  takesMoreOf,
  type CartLine,
  type PresetLine,
} from '../../../shared/cart-rings/cart-line';
import {
  listCartLines,
  toPresetLine,
} from '../../../shared/cart-rings/stored-cart-lines';

const PRESET_IN_CART = { design_type: 'PRESET', status: 'IN_CART' } as const;

@Injectable()
export class PrismaCustomerCarts implements CustomerCarts {
  constructor(private readonly prisma: PrismaService) {}

  list(customerId: string): Promise<CartLine[]> {
    return listCartLines(this.prisma, customerId);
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
      const cart = await listCartLines(tx, customerId);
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

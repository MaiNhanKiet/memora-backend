import { Injectable } from '@nestjs/common';
import type { StockLotStatus, StockMovementType } from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import {
  lockStock,
  serveWaitingRings,
} from '../../../shared/stock-levels/hold-stock';
import {
  LotCodeExistsError,
  StockBelowReservedError,
  StockLotNotFoundError,
  StockTargetNotFoundError,
  type Paged,
  type StockRepository,
  type StockTarget,
  type StoredStockLot,
  type StoredStockMovement,
} from '../application/stock.repository';
import { lotCodePrefix, nextLotCode } from '../domain/lot-code';

type Input<K extends keyof StockRepository> = Parameters<StockRepository[K]>[0];

/** In each round one of the receipts that collide gets its number. */
const LOT_CODE_ATTEMPTS = 10;

const LOT_INCLUDE = {
  ring_variants: {
    select: {
      sku: true,
      ring_templates: { select: { name: true } },
      materials: { select: { name: true } },
      ring_sizes: { select: { code: true } },
    },
  },
  gemstones: { select: { sku: true, name: true } },
} satisfies Prisma.stock_lotsInclude;

const MOVEMENT_INCLUDE = {
  users: { select: { id: true, full_name: true } },
  stock_lots: {
    select: {
      lot_code: true,
      ring_variants: { select: { sku: true } },
      gemstones: { select: { sku: true } },
    },
  },
} satisfies Prisma.stock_movementsInclude;

@Injectable()
export class PrismaStockRepository implements StockRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listLots(query: Input<'listLots'>): Promise<Paged<StoredStockLot>> {
    const where: Prisma.stock_lotsWhereInput = {
      status: query.status,
      ring_variant_id: query.ringVariantId,
      gemstone_id: query.gemstoneId,
      AND: [
        query.kind === 'BLANK' ? { ring_variant_id: { not: null } } : {},
        query.kind === 'GEMSTONE' ? { gemstone_id: { not: null } } : {},
      ],
    };
    if (query.search !== undefined) {
      const text = { contains: query.search, mode: 'insensitive' } as const;
      where.OR = [
        { lot_code: text },
        { ring_variants: { sku: text } },
        { gemstones: { sku: text } },
      ];
    }
    const [rows, total] = await Promise.all([
      this.prisma.stock_lots.findMany({
        where,
        include: LOT_INCLUDE,
        orderBy: [{ received_at: 'desc' }, { id: 'desc' }],
        skip: query.skip,
        take: query.take,
      }),
      this.prisma.stock_lots.count({ where }),
    ]);
    return { items: rows.map(toStoredLot), total };
  }

  async receive(input: Input<'receive'>): Promise<StoredStockLot> {
    const sku = await this.skuOf(input.target);
    if (input.lotCode !== undefined) {
      return this.createLot(input, input.lotCode);
    }
    const prefix = lotCodePrefix(sku, input.receivedAt);
    for (let attempt = 1; ; attempt += 1) {
      const taken = await this.prisma.stock_lots.findMany({
        where: { lot_code: { startsWith: prefix } },
        select: { lot_code: true },
      });
      const lotCode = nextLotCode(
        prefix,
        taken.map(({ lot_code }) => lot_code),
      );
      try {
        return await this.createLot(input, lotCode);
      } catch (error: unknown) {
        if (
          !(error instanceof LotCodeExistsError) ||
          attempt === LOT_CODE_ATTEMPTS
        ) {
          throw error;
        }
      }
    }
  }

  setStatus(input: Input<'setStatus'>): Promise<StoredStockLot> {
    return this.prisma.$transaction(async (tx) => {
      const lot = await lockLot(tx, input.lotId);
      if (lot.status === input.status) return toStoredLot(lot);
      const now = new Date();
      await tx.stock_lots.update({
        where: { id: lot.id },
        data: { status: input.status, updated_at: now },
      });
      await recordAudit(tx, {
        actorUserId: input.actorUserId,
        action:
          input.status === 'BLOCKED'
            ? 'STOCK_LOT_BLOCKED'
            : 'STOCK_LOT_UNBLOCKED',
        entityType: 'stock_lots',
        entityId: lot.id,
        changes: {
          status: [lot.status, input.status],
          ...(input.reason !== undefined && { reason: input.reason }),
        },
      });
      if (input.status === 'ACTIVE') {
        await serveWaitingRings(tx, skuIdOf(lot), now);
      }
      return toStoredLot(await readLot(tx, lot.id));
    });
  }

  adjust(input: Input<'adjust'>): Promise<StoredStockLot> {
    return this.prisma.$transaction(async (tx) => {
      const lot = await lockLot(tx, input.lotId);
      const quantity = lot.quantity_on_hand + input.quantityChange;
      if (quantity < lot.quantity_reserved) throw new StockBelowReservedError();
      const now = new Date();
      await tx.stock_lots.update({
        where: { id: lot.id },
        data: { quantity_on_hand: quantity, updated_at: now },
      });
      await tx.stock_movements.create({
        data: {
          stock_lot_id: lot.id,
          movement_type: 'ADJUST',
          quantity_change: input.quantityChange,
          reason: input.reason,
          performed_by_user_id: input.actorUserId,
          created_at: now,
        },
      });
      if (input.quantityChange > 0) {
        await serveWaitingRings(tx, skuIdOf(lot), now);
      }
      return toStoredLot(await readLot(tx, lot.id));
    });
  }

  async listMovements(
    query: Input<'listMovements'>,
  ): Promise<Paged<StoredStockMovement>> {
    const where: Prisma.stock_movementsWhereInput = {
      stock_lot_id: query.lotId,
      movement_type: query.movementType,
      stock_lots: {
        ring_variant_id: query.ringVariantId,
        gemstone_id: query.gemstoneId,
      },
      created_at: { gte: query.fromDate, lte: query.toDate },
    };
    const [rows, total] = await Promise.all([
      this.prisma.stock_movements.findMany({
        where,
        include: MOVEMENT_INCLUDE,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: query.skip,
        take: query.take,
      }),
      this.prisma.stock_movements.count({ where }),
    ]);
    return { items: rows.map(toStoredMovement), total };
  }

  /** An inactive SKU can still be received. */
  private async skuOf({ kind, id }: StockTarget): Promise<string> {
    const args = { where: { id }, select: { sku: true } };
    const row =
      kind === 'BLANK'
        ? await this.prisma.ring_variants.findUnique(args)
        : await this.prisma.gemstones.findUnique(args);
    if (row === null) throw new StockTargetNotFoundError();
    return row.sku;
  }

  private async createLot(
    input: Input<'receive'>,
    lotCode: string,
  ): Promise<StoredStockLot> {
    const { target } = input;
    const now = new Date();
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockStock(tx);
        const lot = await tx.stock_lots.create({
          data: {
            lot_code: lotCode,
            ring_variant_id: target.kind === 'BLANK' ? target.id : null,
            gemstone_id: target.kind === 'GEMSTONE' ? target.id : null,
            quantity_on_hand: input.quantity,
            unit_cost_vnd: input.unitCostVnd,
            supplier_name: input.supplierName,
            received_at: input.receivedAt,
            updated_at: now,
          },
        });
        await tx.stock_movements.create({
          data: {
            stock_lot_id: lot.id,
            movement_type: 'RECEIVE',
            quantity_change: input.quantity,
            performed_by_user_id: input.actorUserId,
            created_at: now,
          },
        });
        await serveWaitingRings(tx, target.id, now);
        return toStoredLot(await readLot(tx, lot.id));
      });
    } catch (error: unknown) {
      // `lot_code` is the only unique column a receipt can hit.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new LotCodeExistsError();
      }
      throw error;
    }
  }
}

type LotRow = Prisma.stock_lotsGetPayload<{ include: typeof LOT_INCLUDE }>;

/** Read after the lock, so the caller decides on what the transaction before it left. */
async function lockLot(
  tx: Prisma.TransactionClient,
  lotId: string,
): Promise<LotRow> {
  await lockStock(tx);
  return readLot(tx, lotId);
}

async function readLot(
  tx: Prisma.TransactionClient,
  lotId: string,
): Promise<LotRow> {
  const lot = await tx.stock_lots.findUnique({
    where: { id: lotId },
    include: LOT_INCLUDE,
  });
  if (lot === null) throw new StockLotNotFoundError();
  return lot;
}

/** CHECK stock_lots_target_ck: exactly one of them is set. */
function skuIdOf(lot: LotRow): string {
  return lot.ring_variant_id ?? lot.gemstone_id ?? '';
}

// CHECK stock_lots_target_ck: exactly one of ring_variant_id and gemstone_id is set.
function toStoredLot(row: LotRow): StoredStockLot {
  const blank = row.ring_variants;
  return {
    id: row.id,
    lotCode: row.lot_code,
    target: blank
      ? { kind: 'BLANK', id: row.ring_variant_id as string }
      : { kind: 'GEMSTONE', id: row.gemstone_id as string },
    sku: blank?.sku ?? row.gemstones?.sku ?? '',
    name: blank
      ? `${blank.ring_templates.name}, ${blank.materials.name}, size ${blank.ring_sizes.code}`
      : (row.gemstones?.name ?? ''),
    quantityOnHand: row.quantity_on_hand,
    quantityReserved: row.quantity_reserved,
    unitCostVnd: row.unit_cost_vnd,
    supplierName: row.supplier_name,
    status: row.status as StockLotStatus,
    receivedAt: row.received_at,
    updatedAt: row.updated_at,
  };
}

function toStoredMovement(
  row: Prisma.stock_movementsGetPayload<{ include: typeof MOVEMENT_INCLUDE }>,
): StoredStockMovement {
  const lot = row.stock_lots;
  return {
    id: row.id,
    lotId: row.stock_lot_id,
    lotCode: lot.lot_code,
    sku: lot.ring_variants?.sku ?? lot.gemstones?.sku ?? '',
    movementType: row.movement_type as StockMovementType,
    quantityChange: row.quantity_change,
    reason: row.reason,
    performedBy: { userId: row.users.id, fullName: row.users.full_name },
    createdAt: row.created_at,
  };
}

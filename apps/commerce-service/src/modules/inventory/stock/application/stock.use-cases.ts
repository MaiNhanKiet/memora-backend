import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import {
  computeTotalPages,
  getPaginationOffset,
  parseVerifiedActor,
  requireUserActor,
} from '@app/common';
import {
  STOCK_LIMITS,
  STOCK_REASONS,
  type GrpcPaginationRequest,
  type PaginatedGrpcResult,
  type StockAdjustmentRequest,
  type StockLot,
  type StockLotListRequest,
  type StockLotReceiveRequest,
  type StockLotStatus,
  type StockLotStatusRequest,
  type StockMovement,
  type StockMovementListRequest,
} from '@app/contracts';
import { ShortageNotices } from '../../../shared/stock-levels/shortage-notices';
import {
  LotCodeExistsError,
  STOCK_REPOSITORY,
  StockBelowReservedError,
  StockLotNotFoundError,
  StockTargetNotFoundError,
  type Paged,
  type StockChange,
  type StockRepository,
  type StockTarget,
  type StoredStockLot,
  type StoredStockMovement,
} from './stock.repository';

/** A receipt time this far ahead is a clock difference and means now. */
const CLOCK_TOLERANCE_MS = 60_000;

/** `inventory.manage` is checked by the Gateway. */
@Injectable()
export class StockUseCases {
  constructor(
    @Inject(STOCK_REPOSITORY)
    private readonly stock: StockRepository,
    private readonly shortages: ShortageNotices,
  ) {}

  async listLots(
    request: StockLotListRequest,
  ): Promise<PaginatedGrpcResult<StockLot>> {
    requireUserActor(parseVerifiedActor(request.actor));
    const { page, limit } = request.pagination;
    const result = await this.stock.listLots({
      kind: request.kind || undefined,
      ringVariantId: optionalUuid(request.ringVariantId, 'ringVariantId'),
      gemstoneId: optionalUuid(request.gemstoneId, 'gemstoneId'),
      status: request.status || undefined,
      search: request.search?.trim() || undefined,
      ...getPaginationOffset(page, limit),
    });
    return toPage(result, request.pagination, toStockLot);
  }

  async receive(request: StockLotReceiveRequest): Promise<StockLot> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { quantity } = request;
    if (!isWithin(quantity, 1, STOCK_LIMITS.QUANTITY)) {
      throw new BadRequestException(STOCK_REASONS.QUANTITY_INVALID);
    }
    return this.changed(
      this.stock.receive({
        target: toTarget(request),
        quantity,
        lotCode: optionalText(
          request.lotCode,
          'lotCode',
          STOCK_LIMITS.LOT_CODE_LENGTH,
        ),
        unitCostVnd: toUnitCost(request.unitCostVnd),
        supplierName: optionalText(
          request.supplierName,
          'supplierName',
          STOCK_LIMITS.SUPPLIER_NAME_LENGTH,
        ),
        receivedAt: toReceivedAt(request.receivedAt),
        actorUserId: userId,
      }),
    );
  }

  async block(request: StockLotStatusRequest): Promise<StockLot> {
    return this.setStatus(request, 'BLOCKED', toReason(request.reason));
  }

  async unblock(request: StockLotStatusRequest): Promise<StockLot> {
    return this.setStatus(
      request,
      'ACTIVE',
      request.reason?.trim() ? toReason(request.reason) : undefined,
    );
  }

  async adjust(request: StockAdjustmentRequest): Promise<StockLot> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { quantityChange } = request;
    if (!isWithin(Math.abs(quantityChange), 1, STOCK_LIMITS.QUANTITY)) {
      throw new BadRequestException(STOCK_REASONS.QUANTITY_INVALID);
    }
    return this.changed(
      this.stock.adjust({
        lotId: requireUuid(request.lotId, 'lotId'),
        quantityChange,
        reason: toReason(request.reason),
        actorUserId: userId,
      }),
    );
  }

  async listMovements(
    request: StockMovementListRequest,
  ): Promise<PaginatedGrpcResult<StockMovement>> {
    requireUserActor(parseVerifiedActor(request.actor));
    const { page, limit } = request.pagination;
    const result = await this.stock.listMovements({
      lotId: optionalUuid(request.lotId, 'lotId'),
      ringVariantId: optionalUuid(request.ringVariantId, 'ringVariantId'),
      gemstoneId: optionalUuid(request.gemstoneId, 'gemstoneId'),
      movementType: request.movementType || undefined,
      fromDate: optionalDate(request.fromDate, 'fromDate'),
      toDate: optionalDate(request.toDate, 'toDate'),
      ...getPaginationOffset(page, limit),
    });
    return toPage(result, request.pagination, toStockMovement);
  }

  private async setStatus(
    request: StockLotStatusRequest,
    status: StockLotStatus,
    reason: string | undefined,
  ): Promise<StockLot> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    return this.changed(
      this.stock.setStatus({
        lotId: requireUuid(request.lotId, 'lotId'),
        status,
        reason,
        actorUserId: userId,
      }),
    );
  }

  /** Whatever changed the stock: an order that misses a part now is told after the commit. */
  private async changed(work: Promise<StockChange>): Promise<StockLot> {
    const { lot, shortOrders } = await refuse(work);
    this.shortages.opened(shortOrders);
    return toStockLot(lot);
  }
}

function toTarget(request: StockLotReceiveRequest): StockTarget {
  const { ringVariantId, gemstoneId } = request;
  const id = ringVariantId || gemstoneId;
  if (!id || !isUUID(id) || (ringVariantId && gemstoneId)) {
    throw new BadRequestException(STOCK_REASONS.TARGET_INVALID);
  }
  return { kind: ringVariantId ? 'BLANK' : 'GEMSTONE', id };
}

function toUnitCost(value: string | undefined): bigint | undefined {
  if (!value) return undefined;
  if (!/^\d{1,12}$/.test(value) || Number(value) > STOCK_LIMITS.UNIT_COST_VND) {
    throw new BadRequestException(STOCK_REASONS.UNIT_COST_INVALID);
  }
  return BigInt(value);
}

function toReceivedAt(value: string | undefined): Date {
  const now = new Date();
  const receivedAt = optionalDate(value, 'receivedAt') ?? now;
  if (receivedAt.getTime() - now.getTime() > CLOCK_TOLERANCE_MS) {
    throw new BadRequestException(STOCK_REASONS.RECEIVED_IN_FUTURE);
  }
  return receivedAt > now ? now : receivedAt;
}

function toReason(value: string | undefined): string {
  const reason = value?.trim() ?? '';
  const { REASON_MIN_LENGTH, REASON_MAX_LENGTH } = STOCK_LIMITS;
  if (!isWithin(reason.length, REASON_MIN_LENGTH, REASON_MAX_LENGTH)) {
    throw new BadRequestException(STOCK_REASONS.REASON_INVALID);
  }
  return reason;
}

function isWithin(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

function optionalText(
  value: string | undefined,
  field: string,
  maxLength: number,
): string | undefined {
  const text = value?.trim();
  if (text && text.length > maxLength) {
    throw new BadRequestException(`Invalid ${field} parameter`);
  }
  return text || undefined;
}

function requireUuid(value: string, field: string): string {
  if (!isUUID(value)) {
    throw new BadRequestException(`Invalid ${field} parameter`);
  }
  return value;
}

function optionalUuid(
  value: string | undefined,
  field: string,
): string | undefined {
  return value ? requireUuid(value, field) : undefined;
}

function optionalDate(
  value: string | undefined,
  field: string,
): Date | undefined {
  if (!value) return undefined;
  if (!isISO8601(value, { strict: true })) {
    throw new BadRequestException(`Invalid ${field} parameter`);
  }
  return new Date(value);
}

async function refuse<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error: unknown) {
    if (error instanceof StockTargetNotFoundError) {
      throw new NotFoundException(STOCK_REASONS.TARGET_NOT_FOUND);
    }
    if (error instanceof StockLotNotFoundError) {
      throw new NotFoundException(STOCK_REASONS.LOT_NOT_FOUND);
    }
    if (error instanceof LotCodeExistsError) {
      throw new ConflictException(STOCK_REASONS.LOT_CODE_EXISTS);
    }
    if (error instanceof StockBelowReservedError) {
      throw new PreconditionFailedException(STOCK_REASONS.BELOW_RESERVED);
    }
    throw error;
  }
}

function toPage<T, R>(
  { items, total }: Paged<T>,
  { page, limit }: GrpcPaginationRequest,
  map: (item: T) => R,
): PaginatedGrpcResult<R> {
  return {
    data: items.map(map),
    pagination: {
      page,
      limit,
      total,
      totalPages: computeTotalPages(total, limit),
    },
  };
}

function toStockLot(lot: StoredStockLot): StockLot {
  const { kind, id } = lot.target;
  return {
    lotId: lot.id,
    lotCode: lot.lotCode,
    kind,
    ...(kind === 'BLANK' ? { ringVariantId: id } : { gemstoneId: id }),
    sku: lot.sku,
    name: lot.name,
    quantityOnHand: lot.quantityOnHand,
    quantityReserved: lot.quantityReserved,
    quantityAvailable: lot.quantityOnHand - lot.quantityReserved,
    unitCostVnd: lot.unitCostVnd?.toString(),
    supplierName: lot.supplierName ?? undefined,
    status: lot.status,
    receivedAt: lot.receivedAt.toISOString(),
    updatedAt: lot.updatedAt.toISOString(),
  };
}

function toStockMovement(movement: StoredStockMovement): StockMovement {
  return {
    movementId: movement.id,
    lotId: movement.lotId,
    lotCode: movement.lotCode,
    sku: movement.sku,
    movementType: movement.movementType,
    quantityChange: movement.quantityChange,
    reason: movement.reason ?? undefined,
    performedBy: { ...movement.performedBy },
    createdAt: movement.createdAt.toISOString(),
  };
}

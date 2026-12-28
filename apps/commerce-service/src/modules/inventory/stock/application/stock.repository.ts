import type {
  StockLotKind,
  StockLotStatus,
  StockMovementType,
} from '@app/contracts';
import type { ShortOrder } from '../../../shared/stock-levels/write-shortages';

export const STOCK_REPOSITORY = Symbol('STOCK_REPOSITORY');

/** A lot holds one SKU: a Preset blank or a gemstone (INV-01). */
export interface StockTarget {
  readonly kind: StockLotKind;
  readonly id: string;
}

export interface StoredStockLot {
  readonly id: string;
  readonly lotCode: string;
  readonly target: StockTarget;
  readonly sku: string;
  readonly name: string;
  readonly quantityOnHand: number;
  readonly quantityReserved: number;
  readonly unitCostVnd: bigint | null;
  readonly supplierName: string | null;
  readonly status: StockLotStatus;
  readonly receivedAt: Date;
  readonly updatedAt: Date;
}

/** The lot after a change, and the orders that miss a part because of it. */
export interface StockChange {
  readonly lot: StoredStockLot;
  readonly shortOrders: readonly ShortOrder[];
}

export interface StoredStockMovement {
  readonly id: string;
  readonly lotId: string;
  readonly lotCode: string;
  readonly sku: string;
  readonly movementType: StockMovementType;
  readonly quantityChange: number;
  readonly reason: string | null;
  readonly performedBy: { readonly userId: string; readonly fullName: string };
  readonly createdAt: Date;
}

export interface Page {
  readonly skip: number;
  readonly take: number;
}

export interface Paged<T> {
  readonly items: readonly T[];
  readonly total: number;
}

export class StockTargetNotFoundError extends Error {}
export class StockLotNotFoundError extends Error {}
export class LotCodeExistsError extends Error {}
export class StockBelowReservedError extends Error {}

export interface StockRepository {
  listLots(
    query: Page & {
      readonly kind: StockLotKind | undefined;
      readonly ringVariantId: string | undefined;
      readonly gemstoneId: string | undefined;
      readonly status: StockLotStatus | undefined;
      readonly search: string | undefined;
    },
  ): Promise<Paged<StoredStockLot>>;
  /** The lot and its RECEIVE movement in one transaction (INV-03). */
  receive(input: {
    readonly target: StockTarget;
    readonly quantity: number;
    /** Absent: the next free code of the month. */
    readonly lotCode: string | undefined;
    readonly unitCostVnd: bigint | undefined;
    readonly supplierName: string | undefined;
    readonly receivedAt: Date;
    readonly actorUserId: string;
  }): Promise<StockChange>;
  /** Writes nothing when the lot already has this status. */
  setStatus(input: {
    readonly lotId: string;
    readonly status: StockLotStatus;
    readonly reason: string | undefined;
    readonly actorUserId: string;
  }): Promise<StockChange>;
  /** The quantity and its ADJUST movement in one transaction, never below what is reserved (INV-13). */
  adjust(input: {
    readonly lotId: string;
    readonly quantityChange: number;
    readonly reason: string;
    readonly actorUserId: string;
  }): Promise<StockChange>;
  listMovements(
    query: Page & {
      readonly lotId: string | undefined;
      readonly ringVariantId: string | undefined;
      readonly gemstoneId: string | undefined;
      readonly movementType: StockMovementType | undefined;
      readonly fromDate: Date | undefined;
      readonly toDate: Date | undefined;
    },
  ): Promise<Paged<StoredStockMovement>>;
}

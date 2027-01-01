// gRPC contracts of the V3 stock, mirrors proto/inventory/v1/inventory.proto.
// int64 is a string on the wire (`longs: String`).

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';

export const INVENTORY_PACKAGE = 'memora.inventory.v1';
export const STOCK_SERVICE_NAME = 'StockService';

export const STOCK_LOT_KINDS = ['BLANK', 'GEMSTONE'] as const;
export type StockLotKind = (typeof STOCK_LOT_KINDS)[number];

export const STOCK_LOT_STATUSES = ['ACTIVE', 'BLOCKED'] as const;
export type StockLotStatus = (typeof STOCK_LOT_STATUSES)[number];

export const STOCK_MOVEMENT_TYPES = [
  'RECEIVE',
  'ISSUE',
  'RETURN',
  'ADJUST',
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const STOCK_LIMITS = {
  /** Pieces in one receipt or one adjustment. */
  QUANTITY: 100_000,
  UNIT_COST_VND: 100_000_000_000,
  LOT_CODE_LENGTH: 80,
  SUPPLIER_NAME_LENGTH: 200,
  REASON_MIN_LENGTH: 3,
  REASON_MAX_LENGTH: 500,
} as const;

export const STOCK_REASONS = {
  /** 400: not exactly one of ringVariantId and gemstoneId. */
  TARGET_INVALID: 'STOCK_TARGET_INVALID',
  /** 404 */
  TARGET_NOT_FOUND: 'STOCK_TARGET_NOT_FOUND',
  /** 404 */
  LOT_NOT_FOUND: 'STOCK_LOT_NOT_FOUND',
  /** 409 */
  LOT_CODE_EXISTS: 'LOT_CODE_EXISTS',
  /** 400: 0, not whole, or out of STOCK_LIMITS. */
  QUANTITY_INVALID: 'STOCK_QUANTITY_INVALID',
  /** 400 */
  UNIT_COST_INVALID: 'STOCK_UNIT_COST_INVALID',
  /** 400 */
  RECEIVED_IN_FUTURE: 'STOCK_RECEIVED_IN_FUTURE',
  /** 400: missing, too short or too long. */
  REASON_INVALID: 'STOCK_REASON_INVALID',
  /** 412: the lot would hold less than what is reserved, or less than 0. */
  BELOW_RESERVED: 'STOCK_BELOW_RESERVED',
} as const;

export interface StockLot {
  lotId: string;
  lotCode: string;
  kind: StockLotKind;
  ringVariantId?: string;
  gemstoneId?: string;
  sku: string;
  name: string;
  quantityOnHand: number;
  quantityReserved: number;
  quantityAvailable: number;
  /** Absent: not recorded. */
  unitCostVnd?: string;
  supplierName?: string;
  status: StockLotStatus;
  receivedAt: string;
  updatedAt: string;
}

export interface StockLotListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  kind?: StockLotKind;
  ringVariantId?: string;
  gemstoneId?: string;
  status?: StockLotStatus;
  search?: string;
}

export interface StockLotReceiveRequest {
  actor: VerifiedActor;
  ringVariantId?: string;
  gemstoneId?: string;
  quantity: number;
  lotCode?: string;
  unitCostVnd?: string;
  supplierName?: string;
  receivedAt?: string;
}

export interface StockLotStatusRequest {
  actor: VerifiedActor;
  lotId: string;
  reason?: string;
}

export interface StockMovement {
  movementId: string;
  lotId: string;
  lotCode: string;
  sku: string;
  movementType: StockMovementType;
  quantityChange: number;
  reason?: string;
  performedBy: { userId: string; fullName: string };
  createdAt: string;
}

export interface StockMovementListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  lotId?: string;
  ringVariantId?: string;
  gemstoneId?: string;
  movementType?: StockMovementType;
  fromDate?: string;
  toDate?: string;
}

export interface StockAdjustmentRequest {
  actor: VerifiedActor;
  lotId: string;
  quantityChange: number;
  reason: string;
}

export interface StockServiceClient {
  listStockLots(
    request: StockLotListRequest,
    metadata?: Metadata,
  ): Observable<PaginatedGrpcResult<StockLot>>;
  receiveStockLot(
    request: StockLotReceiveRequest,
    metadata?: Metadata,
  ): Observable<StockLot>;
  blockStockLot(
    request: StockLotStatusRequest,
    metadata?: Metadata,
  ): Observable<StockLot>;
  unblockStockLot(
    request: StockLotStatusRequest,
    metadata?: Metadata,
  ): Observable<StockLot>;
  listStockMovements(
    request: StockMovementListRequest,
    metadata?: Metadata,
  ): Observable<PaginatedGrpcResult<StockMovement>>;
  adjustStockLot(
    request: StockAdjustmentRequest,
    metadata?: Metadata,
  ): Observable<StockLot>;
}
